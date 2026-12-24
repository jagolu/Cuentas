import { describe, expect, it } from 'vitest';
import { computeSummary } from './budget';
import type { RecurringById } from './movementMarks';
import type {
  FitItem,
  PrintBlock,
  PrintMeasure,
  PrintMonthInput,
  PrintPayment,
} from './printSheet';
import {
  PRINT_K_MIN,
  blockPayments,
  buildPrintBlocks,
  choosePrintLayout,
  compactCandidates,
  fitColumns,
  groupEntryText,
  normalizeConcept,
  printColumnCount,
  printExportedText,
  printFontPt,
  printFooterRight,
  printSmallFontWarning,
  printTitle,
  printDay,
  repeatedEntryText,
  repeatedTitle,
} from './printSheet';
import { toBudgetMap } from './visibility';
import type { Category, Movement, MonthBudget } from './types';

// ---------- Datos ----------

const cat = (id: string, extra: Partial<Category> = {}): Category => ({
  id,
  name: id[0]!.toUpperCase() + id.slice(1),
  grp: 'opcional',
  budget: 0,
  pool: null,
  external: false,
  sort: 0,
  active: true,
  month_id: null,
  ...extra,
});

let seq = 0;
const mov = (concept: string, amount: number, extra: Partial<Movement> = {}): Movement => {
  seq++;
  return {
    id: `m${seq}`,
    month_id: 'mes',
    category_id: 'comida',
    date: '2026-11-01',
    amount,
    concept,
    status: 'cobrado',
    recurring_id: null,
    debt_payment_id: null,
    sort: seq,
    pay_group: null,
    covers_movement_id: null,
    extra_jar_id: null,
    offsets_movement_id: null,
    created_at: `2026-11-01T00:00:${String(seq).padStart(2, '0')}Z`,
    cleared_at: null,
    ...extra,
  };
};

const recurring: RecurringById = new Map([
  ['quasi', { installments: 12, jar_group: 'Vacunas' }],
  ['termi', { installments: 12, jar_group: 'Vacunas' }],
  ['seguro', { installments: 12, jar_group: null }],
]);

function input(
  categories: Category[],
  movements: Movement[],
  budgets: MonthBudget[] = [],
  firstMovementId: string | null = null,
): PrintMonthInput {
  const summary = computeSummary(
    { base_income: 2000, savings: 300, carry_over: 0 },
    categories,
    toBudgetMap(budgets),
    movements,
  );
  return {
    rows: summary.rows,
    real: summary.real,
    movements,
    recurring,
    firstMovementId,
    ym: 202611,
  };
}

// ---------- Medida falsa ----------
// Línea de pago 10, cabecera de categoría 30, "(sigue)" 10, cabecera de sección 20.

function fakeHeight(b: PrintBlock): number {
  switch (b.kind) {
    case 'section':
      return 20;
    case 'category':
      return 30;
    case 'continued':
    case 'payment':
    case 'pair':
      return 10;
    case 'repeated':
      return 20;
    case 'group':
      return b.list ? 20 : 10 * (1 + b.payments.length);
  }
}

/** Medida falsa: `short` decide qué nombres caben en media columna. */
const fake = (short: (p: PrintPayment) => boolean = () => false): PrintMeasure => ({
  heights: (blocks) => blocks.map(fakeHeight),
  fitsHalf: (payments) => payments.map(short),
});

const item = (
  name: string,
  height: number,
  opts: { glue?: boolean; cont?: boolean } = {},
): FitItem<string> => ({
  block: name,
  height,
  glue: opts.glue ?? false,
  continued: opts.cont ? { block: `${name.split('/')[0]} (sigue)`, height: 10 } : null,
});

const amounts = (blocks: PrintBlock[]) => blocks.map((b) => b.kind);

// ---------- fitColumns ----------

describe('fitColumns', () => {
  const pdf1 = [
    item('A', 30, { glue: true }),
    item('A/1', 10, { cont: true }),
    item('A/2', 10, { cont: true }),
    item('B', 30, { glue: true }),
    item('B/1', 10, { cont: true }),
    item('B/2', 10, { cont: true }),
    item('B/3', 10, { cont: true }),
  ];

  it('PDF-1: la cabecera B no va sola al hueco de 10', () => {
    const fit = fitColumns(pdf1, 2, 60);
    expect(fit).not.toBeNull();
    expect(fit!.columns).toEqual([
      ['A', 'A/1', 'A/2'],
      ['B', 'B/1', 'B/2', 'B/3'],
    ]);
    expect(fit!.height).toBeCloseTo(60, 1);
  });

  it('PDF-2: con columnas de 55 no cabe', () => {
    expect(fitColumns(pdf1, 2, 55)).toBeNull();
  });

  it('PDF-3: la categoría sigue en la columna 2 con "Comida (sigue)"', () => {
    const items = [
      item('Comida', 30, { glue: true }),
      ...[1, 2, 3, 4, 5, 6].map((n) => item(`Comida/${n}`, 10, { cont: true })),
    ];
    const fit = fitColumns(items, 2, 50);
    expect(fit!.columns).toEqual([
      ['Comida', 'Comida/1', 'Comida/2'],
      ['Comida (sigue)', 'Comida/3', 'Comida/4', 'Comida/5', 'Comida/6'],
    ]);
  });

  it('busca la menor altura: las columnas acaban a la misma altura', () => {
    const items = [1, 2, 3, 4].map((n) => item(`x${n}`, 10));
    const fit = fitColumns(items, 2, 100);
    expect(fit!.columns).toEqual([
      ['x1', 'x2'],
      ['x3', 'x4'],
    ]);
    expect(fit!.height).toBeCloseTo(20, 1);
  });

  it('un bloque que no cabe en una columna vacía hace que no quepa', () => {
    expect(fitColumns([item('a', 10), item('grande', 70)], 4, 60)).toBeNull();
  });
});

describe('printColumnCount', () => {
  it('al menos 4 columnas de 250 px separadas 22', () => {
    expect(printColumnCount(1047)).toBe(4);
    expect(printColumnCount(1047 / 0.73)).toBe(5);
    expect(printColumnCount(1609)).toBe(5);
    expect(printColumnCount(1610)).toBe(6);
  });
});

// ---------- Paso 2 ----------

describe('paso 2: subcolumnas y nombres largos repetidos', () => {
  const comida = cat('comida', { budget: 100 });
  const budgets: MonthBudget[] = [
    { month_id: 'mes', category_id: 'comida', original: 100, prevision: 100 },
  ];

  it('PDF-4: 5 pagos cortos van por filas (1, 2), (3, 4), (5, vacío)', () => {
    const ms = ['1', '2', '3', '4', '5'].map((c) => mov(c, 1));
    const blocks = buildPrintBlocks(input([comida], ms, budgets), 2, () => true);
    const pairs = blocks.filter((b) => b.kind === 'pair');
    expect(pairs.map((b) => [b.left.concept, b.right?.concept ?? null])).toEqual([
      ['1', '2'],
      ['3', '4'],
      ['5', null],
    ]);
  });

  it('las filas ocupan el sitio del primero; los demás conservan su orden', () => {
    const ms = [
      mov('Un nombre larguísimo', 5),
      mov('a', 1),
      mov('Otro nombre larguísimo', 6),
      mov('b', 1),
      mov('c', 1),
      mov('d', 1),
    ];
    const short = (p: PrintPayment) => p.concept.length === 1;
    const blocks = buildPrintBlocks(input([comida], ms, budgets), 2, short);
    expect(amounts(blocks)).toEqual(['section', 'category', 'payment', 'pair', 'pair', 'payment']);
  });

  it('PDF-5: con 3 pagos cortos no hay subcolumnas', () => {
    const ms = ['1', '2', '3'].map((c) => mov(c, 1));
    const blocks = buildPrintBlocks(input([comida], ms, budgets), 2, () => true);
    expect(amounts(blocks)).toEqual(['section', 'category', 'payment', 'payment', 'payment']);
  });

  it('PDF-6: "Hamburguesa Glovo ×3 · 27,45 €" con "04 9,40 · 06 9,75 · 22 8,30"', () => {
    const ms = [
      mov('Hamburguesa Glovo', 8.3, { date: '2026-11-22' }),
      mov('Hamburguesa Glovo', 9.4, { date: '2026-11-04' }),
      mov('Hamburguesa Glovo', 9.75, { date: '2026-11-06' }),
    ];
    const blocks = buildPrintBlocks(input([comida], ms, budgets), 2, () => false);
    const rep = blocks.find((b) => b.kind === 'repeated');
    expect(rep).toBeDefined();
    expect(repeatedTitle(rep!)).toBe('Hamburguesa Glovo ×3 · 27,45 €');
    expect(rep!.payments.map(repeatedEntryText).join(' · ')).toBe('04 9,40 · 06 9,75 · 22 8,30');
    expect(blocks.filter((b) => b.kind === 'payment')).toHaveLength(0);
  });

  it('un pago con fecha de otro mes lleva el mes: "24/12"', () => {
    expect(printDay('2027-01-04', 202701)).toBe('04');
    expect(printDay('2026-12-24', 202701)).toBe('24/12');
  });

  it('PDF-7: "amazon" y "Amazon " se juntan; "Amazon devolución" sigue en su línea', () => {
    const ms = [
      mov('amazon', 13, { date: '2026-11-03' }),
      mov('Amazon ', 10.5, { date: '2026-11-10' }),
      mov('Amazon devolución', -9.99, { date: '2026-11-12' }),
    ];
    const blocks = buildPrintBlocks(input([comida], ms, budgets), 2, () => false);
    const rep = blocks.find((b) => b.kind === 'repeated');
    expect(repeatedTitle(rep!)).toBe('Amazon ×2 · 23,50 €');
    expect(rep!.payments.map(repeatedEntryText)).toEqual(['03 13,00', '10 10,50']);
    const solo = blocks.filter((b) => b.kind === 'payment');
    expect(solo.map((b) => b.payment.concept)).toEqual(['Amazon devolución']);
    expect(repeatedEntryText(solo[0]!.payment)).toBe('12 +9,99');
  });

  it('PDF-8: un pago enlazado a una deuda no se junta con otro del mismo nombre', () => {
    const ms = [mov('Cena con Carlos', 60), mov('Cena con Carlos', 30, { debt_payment_id: 'dp1' })];
    const blocks = buildPrintBlocks(input([comida], ms, budgets), 2, () => false);
    expect(amounts(blocks)).toEqual(['section', 'category', 'payment', 'payment']);
    expect(blocks.filter((b) => b.kind === 'payment').map((b) => b.payment.linked)).toEqual([
      false,
      true,
    ]);
  });

  it('las huchas y los pagos de un grupo nunca van en subcolumnas ni en listas', () => {
    const ms = [
      mov('a', 1),
      mov('b', 1),
      mov('c', 1),
      mov('Seguro (3/12)', 10, { recurring_id: 'seguro' }),
      mov('g1', 2, { pay_group: 'Grupo' }),
      mov('g2', 2, { pay_group: 'Grupo' }),
    ];
    const inp = input([comida], ms, budgets);
    expect(compactCandidates(inp).map((p) => p.concept)).toEqual(['a', 'b', 'c']);
    const blocks = buildPrintBlocks(inp, 2, () => true);
    // Solo 3 cortos elegibles: sin subcolumnas.
    expect(amounts(blocks)).toEqual([
      'section',
      'category',
      'payment',
      'payment',
      'payment',
      'payment',
      'group',
    ]);
    const hucha = blocks.find((b) => b.kind === 'payment' && b.payment.jar);
    expect(hucha).toBeDefined();
  });

  it('normalizeConcept no distingue mayúsculas, tildes ni espacios sobrantes', () => {
    expect(normalizeConcept('  Cafetería   CENTRAL ')).toBe('cafeteria central');
  });
});

// ---------- Paso 3 ----------

describe('paso 3: superhuchas y grupos en una línea', () => {
  it('la superhucha pasa a lista: "Hucha vacuna Quasi (11/12) 4,50 · …"', () => {
    const ms = [
      mov('Hucha vacuna Quasi (11/12)', 4.5, { recurring_id: 'quasi', status: 'interno' }),
      mov('Hucha vacuna Termi (2/12)', 4.5, { recurring_id: 'termi', status: 'interno' }),
    ];
    const inp = input([cat('comida')], ms);
    const d = buildPrintBlocks(inp, 2).find((b) => b.kind === 'group');
    const l = buildPrintBlocks(inp, 3).find((b) => b.kind === 'group');
    expect(d!.list).toBe(false);
    expect(l!.list).toBe(true);
    expect(l!.variant).toBe('jar');
    expect(l!.name).toBe('Vacunas');
    expect(l!.status).toBe('interno');
    expect(l!.payments.map(groupEntryText).join(' · ')).toBe(
      'Hucha vacuna Quasi (11/12) ■ 4,50 · Hucha vacuna Termi (2/12) ■ 4,50',
    );
  });
});

// ---------- Cabeceras ----------

describe('cabeceras', () => {
  it('Fijos y Opcionales con su total real; chips y "N pagos" sin presupuesto', () => {
    const cats = [
      cat('casa', { grp: 'fijo', external: true, budget: 500 }),
      cat('viaje', { month_id: 'mes', pool: 'Javi' }),
    ];
    const budgets: MonthBudget[] = [
      { month_id: 'mes', category_id: 'casa', original: 500, prevision: 500 },
    ];
    const ms = [
      mov('Alquiler', 520, { category_id: 'casa' }),
      mov('Tren', 40, { category_id: 'viaje' }),
      mov('Hotel', 80, { category_id: 'viaje' }),
    ];
    const blocks = buildPrintBlocks(input(cats, ms, budgets), 1);
    const sections = blocks.filter((b) => b.kind === 'section');
    expect(sections.map((b) => [b.title, b.total])).toEqual([
      ['Fijos', 520],
      ['Opcionales', 120],
    ]);
    const heads = blocks.filter((b) => b.kind === 'category').map((b) => b.category);
    expect(heads[0]!.chips).toEqual(['otra cuenta']);
    expect(heads[0]!.note).toEqual({ kind: 'extra', spent: 520, extra: 20 });
    expect(heads[0]!.bar?.tone).toBe('extra');
    expect(heads[1]!.chips).toEqual(['Javi', 'solo este mes']);
    expect(heads[1]!.note).toEqual({ kind: 'count', count: 2 });
    expect(heads[1]!.bar).toBeNull();
  });

  it('marca "1.º" y 🔗 en los pagos', () => {
    const a = mov('Café', 2);
    const b = mov('Parte de Carlos', -10, { covers_movement_id: 'x', status: 'interno' });
    const blocks = buildPrintBlocks(input([cat('comida')], [a, b], [], a.id), 1);
    const pays = blocks.filter((x) => x.kind === 'payment').map((x) => x.payment);
    expect(pays.map((p) => [p.first, p.linked])).toEqual([
      [true, false],
      [false, true],
    ]);
  });
});

// ---------- Elección de paso y escala ----------

/** Mes de prueba variado: fijos, opcionales, cortos, largos repetidos, superhucha y grupo. */
function variedMonth() {
  const cats = [
    cat('casa', { grp: 'fijo', budget: 600 }),
    cat('comida', { budget: 300 }),
    cat('ocio', { budget: 100 }),
  ];
  const budgets: MonthBudget[] = cats.map((c) => ({
    month_id: 'mes',
    category_id: c.id,
    original: c.budget,
    prevision: c.budget,
  }));
  const ms = [
    mov('Alquiler', 550, { category_id: 'casa' }),
    mov('Luz', 41.2, { category_id: 'casa', status: 'previsto' }),
    mov('Hucha vacuna Quasi (11/12)', 4.5, { category_id: 'casa', recurring_id: 'quasi' }),
    mov('Hucha vacuna Termi (2/12)', 4.5, { category_id: 'casa', recurring_id: 'termi' }),
    ...['pan', 'fruta', 'leche', 'café', 'agua'].map((c, i) =>
      mov(c, 1 + i, { date: `2026-11-0${i + 1}` }),
    ),
    mov('Hamburguesa Glovo', 8.3, { date: '2026-11-22' }),
    mov('Hamburguesa Glovo', 9.4, { date: '2026-11-04' }),
    mov('Mercadona compra grande', 80.15),
    mov('Devolución Mercadona compra', -12.5),
    mov('Cine', 9, { category_id: 'ocio', pay_group: 'Cine + cena' }),
    mov('Cena', 31, { category_id: 'ocio', pay_group: 'Cine + cena' }),
    mov('Cena con Carlos', 60, { category_id: 'ocio' }),
    mov('Cena con Carlos', -30, {
      category_id: 'ocio',
      status: 'interno',
      covers_movement_id: 'x',
    }),
  ];
  return input(cats, ms, budgets);
}

const shortConcepts = (p: PrintPayment) => p.concept.length <= 6;

describe('choosePrintLayout', () => {
  it('PDF-9: un mes que cabe con el paso 1 y k = 1', () => {
    const layout = choosePrintLayout(variedMonth(), { width: 1047, height: 500 }, fake());
    expect(layout.step).toBe(1);
    expect(layout.k).toBe(1);
    expect(layout.fits).toBe(true);
    expect(layout.columnCount).toBe(4);
    expect(printFontPt(layout.k)).toBe('8,3');
    expect(printFooterRight(layout)).toBe('Letra de los pagos a 8,3 pt');
    expect(printFooterRight(layout)).not.toContain('Compactado');
    expect(printSmallFontWarning(layout)).toBeNull();
  });

  it('baja la escala antes de pasar al paso 2', () => {
    // Paso 1 a k = 1: 4 columnas de 60. Con el contenido (≈ 380) hace falta menos letra.
    const layout = choosePrintLayout(variedMonth(), { width: 1047, height: 90 }, fake());
    expect(layout.step).toBe(1);
    expect(layout.k).toBeLessThan(1);
    expect(layout.k).toBeGreaterThanOrEqual(PRINT_K_MIN);
  });

  it('pasa al paso 2 solo si el paso 1 no cabe con ninguna k hasta k_min', () => {
    const big = input(
      [cat('comida')],
      Array.from({ length: 60 }, (_, i) => mov(`p${i}`, 1)),
    );
    // Paso 1: 60 líneas + cabeceras = 650. Paso 2: 30 filas + cabeceras = 350.
    const zone = { width: 1047, height: 80 };
    const layout = choosePrintLayout(big, zone, fake(shortConcepts));
    expect(layout.step).toBe(2);
    expect(printFooterRight(layout)).toMatch(
      /^Compactado: nombres cortos en dos subcolumnas, nombres largos repetidos en una línea · letra de los pagos a \d,\d pt$/,
    );
  });

  it('paso 3 cuando las superhuchas y grupos desplegados no caben', () => {
    const ms = Array.from({ length: 40 }, (_, i) =>
      mov(`Hucha ${i}`, 1, { recurring_id: i % 2 ? 'quasi' : 'termi' }),
    );
    const layout = choosePrintLayout(
      input([cat('comida')], ms),
      { width: 1047, height: 100 },
      fake(),
    );
    expect(layout.step).toBe(3);
    expect(printFooterRight(layout)).toContain('superhuchas y grupos en una línea');
  });

  it('PDF-10: si no cabe con ningún paso a k_min, último recurso con aviso', () => {
    const ms = Array.from({ length: 400 }, (_, i) => mov(`Pago distinto número ${i}`, 1));
    const layout = choosePrintLayout(
      input([cat('comida')], ms),
      { width: 1047, height: 500 },
      fake(),
    );
    expect(layout.step).toBe(3);
    expect(layout.k).toBeLessThan(PRINT_K_MIN);
    expect(layout.fits).toBe(true);
    expect(printSmallFontWarning(layout)).toBe(
      `Este mes sale a ${printFontPt(layout.k)} pt, por debajo de lo cómodo para imprimir`,
    );
    expect(printSmallFontWarning(layout)).toMatch(/sale a \d,\d pt/);
  });

  it('si no cabe ni a 0,30, la hoja sale igual con todos los pagos (fits: false)', () => {
    const ms = Array.from({ length: 3000 }, (_, i) => mov(`Pago ${i}`, 1));
    const layout = choosePrintLayout(
      input([cat('comida')], ms),
      { width: 1047, height: 100 },
      fake(),
    );
    expect(layout.fits).toBe(false);
    expect(layout.k).toBe(0.3);
    expect(layout.columns.flat().flatMap(blockPayments)).toHaveLength(3000);
  });

  it('PDF-11: en cualquier paso salen todos los movimientos y cada categoría suma su spent', () => {
    const inp = variedMonth();
    for (const step of [1, 2, 3] as const) {
      const blocks = buildPrintBlocks(inp, step, shortConcepts);
      const payments = blocks.flatMap(blockPayments);
      expect(payments.map((p) => p.id).sort()).toEqual(inp.movements.map((m) => m.id).sort());
      for (const row of inp.rows) {
        const sum = payments
          .filter((p) => p.categoryId === row.id)
          .reduce((s, p) => Math.round((s + p.amount) * 100) / 100, 0);
        expect(sum).toBe(row.spent);
      }
    }
    // También tras repartir en columnas.
    const layout = choosePrintLayout(inp, { width: 1047, height: 60 }, fake(shortConcepts));
    const shown = layout.columns.flat().flatMap(blockPayments);
    expect(shown).toHaveLength(inp.movements.length);
  });

  it('"(sigue)" al continuar una categoría en otra columna', () => {
    const big = input(
      [cat('comida')],
      Array.from({ length: 20 }, (_, i) => mov(`Pago distinto ${i}`, 1)),
    );
    const layout = choosePrintLayout(big, { width: 1047, height: 90 }, fake());
    const firsts = layout.columns.slice(1).map((c) => c[0]);
    expect(firsts.every((b) => b?.kind === 'continued' && b.name === 'Comida')).toBe(true);
  });
});

describe('textos', () => {
  it('título del documento y pie', () => {
    expect(printTitle(202611)).toBe('Cuentas 2026-11');
    expect(printExportedText(new Date(2026, 11, 9))).toBe(
      'Exportado el 9 dic 2026 · todos los pagos',
    );
    expect(printFontPt(0.73)).toBe('6,0');
    expect(printFooterRight({ step: 3, k: 0.8 })).toBe(
      'Compactado: nombres cortos en dos subcolumnas, nombres largos repetidos en una línea, superhuchas y grupos en una línea · letra de los pagos a 6,6 pt',
    );
  });

  it('entradas de lista: previsto con ○, interno con ■ y negativos con +', () => {
    expect(repeatedEntryText({ day: '04', amount: 9.4, status: 'previsto' })).toBe('04 ○ 9,40');
    expect(repeatedEntryText({ day: '04', amount: -3, status: 'interno' })).toBe('04 ■ +3,00');
  });
});
