// Hoja PDF de un mes (spec 03 § "PDF del mes"): una sola hoja A4 apaisada.
// Lógica pura: los bloques de cada paso, el reparto en columnas (`fitColumns`) y la elección
// de paso y escala. La vista solo mide (con `PrintMeasure`) y pinta.
import type { CategoryBar, CategoryNote } from './categoryView';
import { categoryBar, categoryNote, dayMonth } from './categoryView';
import { amountText, eur, r2, sumBy } from './money';
import { ymOfDate } from './month';
import type { RecurringById } from './movementMarks';
import { groupMonthMovements, isJarMovement, jarGroupStatus } from './movementMarks';
import type { Category, CategoryRow, Group, GroupTotals, Movement, MovementStatus } from './types';

/** Escala mínima cómoda: la letra de los pagos a unos 6 pt. */
export const PRINT_K_MIN = 0.73;
/** Último recurso: la escala no baja de aquí. */
export const PRINT_K_LAST = 0.3;
/** Ancho mínimo de una columna sin escalar (px). */
export const PRINT_COL_MIN = 250;
/** Separación entre columnas (px). */
export const PRINT_COL_GAP = 22;
/** Columnas mínimas de la zona de pagos. */
export const PRINT_MIN_COLS = 4;
/** Separación entre las dos subcolumnas de los nombres cortos (px). */
export const PRINT_PAIR_GAP = 10;
/** Letra de los pagos con `k = 1` (px). */
export const PRINT_FONT_PX = 11;

export type PrintStep = 1 | 2 | 3;

/** Un pago tal como sale en la hoja. */
export interface PrintPayment {
  id: string;
  categoryId: string;
  concept: string;
  /** ISO `YYYY-MM-DD`. */
  date: string;
  /** Día que sale en celdas y listas (`printDay`). */
  day: string;
  amount: number;
  status: MovementStatus;
  /** Hucha (recurrente con cuotas): borde y fondo lila. */
  jar: boolean;
  /** Primer gasto imputado del mes: "1.º". */
  first: boolean;
  /** Enlazado a Atrasos (abono de una deuda o compensación de un pago por otra persona): 🔗. */
  linked: boolean;
}

/** Texto pequeño de la categoría: el del Mes o, si no tiene presupuesto, "N pagos". */
export type PrintNote = CategoryNote | { kind: 'count'; count: number };

export interface PrintCategoryHead {
  id: string;
  name: string;
  /** Bolsa, "solo este mes" y "otra cuenta". */
  chips: string[];
  total: number;
  note: PrintNote;
  /** Solo si la categoría tiene presupuesto (`original > 0` o `prevision > 0`). */
  bar: CategoryBar | null;
}

interface BlockBase {
  /** Única en la hoja; el mismo `key` es siempre el mismo contenido. */
  key: string;
  /** Categoría a la que pertenece; null en la cabecera de "Fijos" / "Opcionales". */
  categoryId: string | null;
}

export type PrintBlock = BlockBase &
  (
    | { kind: 'section'; title: string; total: number }
    | { kind: 'category'; category: PrintCategoryHead }
    /** "Comida (sigue)" al empezar una columna a mitad de categoría. */
    | { kind: 'continued'; name: string }
    | { kind: 'payment'; payment: PrintPayment }
    /** Paso 2: dos nombres cortos en una fila (izquierda y derecha). */
    | { kind: 'pair'; left: PrintPayment; right: PrintPayment | null }
    /** Paso 2: nombres largos repetidos en una línea; `payments` por orden de fecha. */
    | {
        kind: 'repeated';
        name: string;
        total: number;
        status: MovementStatus;
        payments: PrintPayment[];
      }
    /** Superhucha (`jar`) o grupo de pagos (`group`). `list`: paso 3, en formato de lista. */
    | {
        kind: 'group';
        variant: 'jar' | 'group';
        name: string;
        total: number;
        status: MovementStatus;
        payments: PrintPayment[];
        list: boolean;
      }
  );

/** Lo que necesita la hoja del mes (los mismos datos que ya carga el Mes). */
export interface PrintMonthInput {
  /** Mes de la hoja. */
  ym: number;
  /** `summary.rows`, en el orden del Mes. */
  rows: readonly CategoryRow<Category>[];
  /** Totales reales de Fijos y Opcionales (`summary.real`). */
  real: Pick<GroupTotals, 'fijos' | 'opcionales'>;
  /** Movimientos del mes en el orden del Mes. */
  movements: readonly Movement[];
  recurring: RecurringById;
  firstMovementId: string | null;
}

const SECTIONS: { grp: Group; title: string; total: (r: PrintMonthInput['real']) => number }[] = [
  { grp: 'fijo', title: 'Fijos', total: (r) => r.fijos },
  { grp: 'opcional', title: 'Opcionales', total: (r) => r.opcionales },
];

/** Concepto para comparar: sin mayúsculas, tildes ni espacios sobrantes. */
export function normalizeConcept(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Concepto sin espacios sobrantes. */
export const cleanPrintConcept = (s: string): string => s.replace(/\s+/g, ' ').trim();

function toPayment(m: Movement, input: PrintMonthInput): PrintPayment {
  return {
    id: m.id,
    categoryId: m.category_id,
    concept: m.concept,
    date: m.date,
    day: printDay(m.date, input.ym),
    amount: m.amount,
    status: m.status,
    jar: isJarMovement(m, input.recurring),
    first: m.id === input.firstMovementId,
    linked: m.debt_payment_id != null || m.covers_movement_id != null,
  };
}

function categoryHead(row: CategoryRow<Category>, count: number): PrintCategoryHead {
  const chips: string[] = [];
  if (row.pool) chips.push(row.pool);
  if (row.month_id != null) chips.push('solo este mes');
  if (row.external) chips.push('otra cuenta');
  const hasBudget = row.original > 0 || row.prevision > 0;
  return {
    id: row.id,
    name: row.name,
    chips,
    total: row.total,
    note: hasBudget ? categoryNote(row) : { kind: 'count', count },
    bar: hasBudget ? categoryBar(row) : null,
  };
}

/** Elementos del Mes de una categoría: pagos sueltos, superhuchas y grupos de pagos. */
function categoryItems(input: PrintMonthInput, categoryId: string) {
  const movements = input.movements.filter((m) => m.category_id === categoryId);
  return groupMonthMovements(movements, input.recurring).map((item) =>
    item.kind === 'movement'
      ? { kind: 'movement' as const, payment: toPayment(item.movement, input) }
      : {
          kind: item.kind,
          name: item.name,
          total: item.total,
          status: item.status,
          payments: item.movements.map((m) => toPayment(m, input)),
        },
  );
}

/**
 * Pagos que pueden ir en subcolumnas o en listas (paso 2): los sueltos que no son huchas ni
 * están enlazados a Atrasos. Los de una superhucha o un grupo de pagos nunca.
 */
export function compactCandidates(input: PrintMonthInput): PrintPayment[] {
  return input.rows.flatMap((row) =>
    categoryItems(input, row.id).flatMap((item) =>
      item.kind === 'movement' && !item.payment.jar && !item.payment.linked ? [item.payment] : [],
    ),
  );
}

/** Nombre que se ve en una línea de repetidos: el primero que empiece por mayúscula, o el primero. */
function repeatedName(payments: readonly PrintPayment[]): string {
  const names = payments.map((p) => cleanPrintConcept(p.concept));
  return names.find((n) => /^\p{Lu}/u.test(n)) ?? names[0] ?? '';
}

const byDate = (a: PrintPayment, b: PrintPayment) => a.date.localeCompare(b.date);

/**
 * Bloques de la zona de pagos con el paso `step`, sin las líneas "(sigue)" (las pone
 * `fitColumns`). `isShort` dice si la celda de un pago cabe en una línea en media columna;
 * solo se usa desde el paso 2.
 */
export function buildPrintBlocks(
  input: PrintMonthInput,
  step: PrintStep,
  isShort: (p: PrintPayment) => boolean = () => false,
): PrintBlock[] {
  const blocks: PrintBlock[] = [];
  for (const section of SECTIONS) {
    const rows = input.rows.filter((r) => r.grp === section.grp);
    if (rows.length === 0) continue;
    blocks.push({
      kind: 'section',
      key: `sec:${section.grp}`,
      categoryId: null,
      title: section.title,
      total: section.total(input.real),
    });
    for (const row of rows) {
      const items = categoryItems(input, row.id);
      const count = items.reduce((n, i) => n + (i.kind === 'movement' ? 1 : i.payments.length), 0);
      blocks.push({
        kind: 'category',
        key: `cat:${row.id}`,
        categoryId: row.id,
        category: categoryHead(row, count),
      });
      blocks.push(...categoryBlocks(row.id, items, step, isShort));
    }
  }
  return blocks;
}

type Item = ReturnType<typeof categoryItems>[number];

function categoryBlocks(
  categoryId: string,
  items: Item[],
  step: PrintStep,
  isShort: (p: PrintPayment) => boolean,
): PrintBlock[] {
  const eligible = (i: Item): i is Extract<Item, { kind: 'movement' }> =>
    step >= 2 && i.kind === 'movement' && !i.payment.jar && !i.payment.linked;

  // Nombres cortos: en subcolumnas solo si hay 4 o más.
  const shorts = items.filter(eligible).filter((i) => isShort(i.payment));
  const paired = new Set<string>(shorts.length >= 4 ? shorts.map((i) => i.payment.id) : []);

  // Nombres largos repetidos: los que no son cortos y comparten nombre.
  const longs = new Map<string, PrintPayment[]>();
  for (const i of items) {
    if (!eligible(i) || isShort(i.payment)) continue;
    const name = normalizeConcept(i.payment.concept);
    const list = longs.get(name);
    if (list) list.push(i.payment);
    else longs.set(name, [i.payment]);
  }
  const repeatedOf = new Map<string, string>();
  for (const [name, list] of longs) {
    if (list.length > 1) for (const p of list) repeatedOf.set(p.id, name);
  }

  const blocks: PrintBlock[] = [];
  let pairsDone = false;
  const repeatedDone = new Set<string>();
  for (const item of items) {
    if (item.kind !== 'movement') {
      blocks.push({
        kind: 'group',
        key: `${item.kind}:${categoryId}:${item.name.toLocaleLowerCase('es')}:${step >= 3 ? 'l' : 'd'}`,
        categoryId,
        variant: item.kind,
        name: item.name,
        total: item.total,
        status: item.status,
        payments: item.payments,
        list: step >= 3,
      });
      continue;
    }
    const p = item.payment;
    if (paired.has(p.id)) {
      if (pairsDone) continue;
      pairsDone = true;
      for (let i = 0; i < shorts.length; i += 2) {
        const left = shorts[i]!.payment;
        const right = shorts[i + 1]?.payment ?? null;
        blocks.push({
          kind: 'pair',
          key: `pair:${left.id}:${right?.id ?? ''}`,
          categoryId,
          left,
          right,
        });
      }
      continue;
    }
    const name = repeatedOf.get(p.id);
    if (name !== undefined) {
      if (repeatedDone.has(name)) continue;
      repeatedDone.add(name);
      const payments = longs.get(name)!.slice().sort(byDate);
      blocks.push({
        kind: 'repeated',
        key: `rep:${categoryId}:${name}`,
        categoryId,
        name: repeatedName(longs.get(name)!),
        total: sumBy(payments, (x) => x.amount),
        status: jarGroupStatus(payments),
        payments,
      });
      continue;
    }
    blocks.push({ kind: 'payment', key: `pay:${p.id}`, categoryId, payment: p });
  }
  return blocks;
}

/** Línea "Comida (sigue)" de una categoría. */
export function continuedBlock(categoryId: string, name: string): PrintBlock {
  return { kind: 'continued', key: `sigue:${categoryId}`, categoryId, name };
}

/** Pagos que aparecen en un bloque. */
export function blockPayments(block: PrintBlock): PrintPayment[] {
  switch (block.kind) {
    case 'payment':
      return [block.payment];
    case 'pair':
      return block.right ? [block.left, block.right] : [block.left];
    case 'repeated':
    case 'group':
      return block.payments;
    default:
      return [];
  }
}

// ---------- Reparto en columnas ----------

export interface FitItem<B> {
  block: B;
  height: number;
  /** Va pegado al siguiente (cabeceras): si no caben juntos, pasan los dos a otra columna. */
  glue: boolean;
  /** Línea "(sigue)" que se pone delante si este bloque abre una columna nueva. */
  continued: { block: B; height: number } | null;
}

export interface ColumnsFit<B> {
  columns: B[][];
  /** Altura de columna con la que se ha repartido (la menor con la que cabe). */
  height: number;
}

const EPS = 1e-6;

/** Reparte los bloques en columnas de alto `height`; null si hacen falta más de `count`. */
function flow<B>(items: readonly FitItem<B>[], count: number, height: number): B[][] | null {
  const columns: B[][] = [[]];
  let used = 0;
  let i = 0;
  while (i < items.length) {
    let j = i;
    while (j < items.length - 1 && items[j]!.glue) j++;
    const unit = items.slice(i, j + 1);
    const unitHeight = unit.reduce((h, it) => h + it.height, 0);
    if (columns[columns.length - 1]!.length > 0 && used + unitHeight > height + EPS) {
      if (columns.length >= count) return null;
      columns.push([]);
      used = 0;
      const cont = items[i]!.continued;
      if (cont) {
        columns[columns.length - 1]!.push(cont.block);
        used += cont.height;
      }
    }
    if (used + unitHeight > height + EPS) return null;
    columns[columns.length - 1]!.push(...unit.map((it) => it.block));
    used += unitHeight;
    i = j + 1;
  }
  return columns;
}

/**
 * Coloca los bloques seguidos en `count` columnas de alto `height`. Un bloque va a la columna
 * siguiente si no cabe en lo que queda; las cabeceras van pegadas a su primer bloque; al
 * continuar una categoría se pone su "(sigue)". Si cabe, busca la menor altura con la que sigue
 * cabiendo (las columnas acaban a la misma altura). null si no cabe.
 */
export function fitColumns<B>(
  items: readonly FitItem<B>[],
  count: number,
  height: number,
): ColumnsFit<B> | null {
  if (flow(items, count, height) === null) return null;
  let lo = 0;
  let hi = height;
  for (let n = 0; n < 40 && hi - lo > 0.01; n++) {
    const mid = (lo + hi) / 2;
    if (flow(items, count, mid) === null) lo = mid;
    else hi = mid;
  }
  return { columns: flow(items, count, hi)!, height: hi };
}

/** Columnas con el ancho `width` (sin escalar): al menos 4, de al menos 250 px y separadas 22. */
export function printColumnCount(width: number): number {
  return Math.max(
    PRINT_MIN_COLS,
    Math.floor((width + PRINT_COL_GAP) / (PRINT_COL_MIN + PRINT_COL_GAP)),
  );
}

/** Ancho de cada columna con `count` columnas en `width`. */
export function printColumnWidth(width: number, count: number): number {
  return (width - PRINT_COL_GAP * (count - 1)) / count;
}

/** Ancho de media columna (una subcolumna de los nombres cortos). */
export function printHalfWidth(columnWidth: number): number {
  return (columnWidth - PRINT_PAIR_GAP) / 2;
}

// ---------- Elección de paso y escala ----------

/** Medidas que pone la vista (el DOM con los estilos de impresión) y los tests (fijas). */
export interface PrintMeasure {
  /** Alto (px sin escalar) de cada bloque con el ancho `width`. */
  heights(blocks: readonly PrintBlock[], width: number): number[];
  /** ¿La celda corta de cada pago (punto, concepto, día e importe) cabe en una línea en `width`? */
  fitsHalf(payments: readonly PrintPayment[], width: number): boolean[];
}

export interface PrintLayout {
  step: PrintStep;
  /** Escala de la zona de pagos. */
  k: number;
  /** false solo si no cabe ni con el último recurso: entonces se sale por abajo. */
  fits: boolean;
  columns: PrintBlock[][];
  columnCount: number;
  /** Ancho de cada columna, sin escalar. */
  columnWidth: number;
  /** Alto con el que se han repartido las columnas, sin escalar. */
  columnHeight: number;
}

/** Tamaño de la zona de pagos con `k = 1` (px). */
export interface PrintZone {
  width: number;
  height: number;
}

function tryLayout(
  input: PrintMonthInput,
  zone: PrintZone,
  measure: PrintMeasure,
  step: PrintStep,
  k: number,
  candidates: readonly PrintPayment[],
  force = false,
): PrintLayout | null {
  const width = zone.width / k;
  const height = zone.height / k;
  const columnCount = printColumnCount(width);
  const columnWidth = printColumnWidth(width, columnCount);

  let isShort: (p: PrintPayment) => boolean = () => false;
  if (step >= 2 && candidates.length > 0) {
    const fits = measure.fitsHalf(candidates, printHalfWidth(columnWidth));
    const short = new Set(candidates.filter((_, i) => fits[i]).map((p) => p.id));
    isShort = (p) => short.has(p.id);
  }
  const blocks = buildPrintBlocks(input, step, isShort);
  const names = new Map(input.rows.map((r) => [r.id, r.name]));
  const conts = new Map<string, PrintBlock>();
  for (const b of blocks) {
    if (b.categoryId !== null && !conts.has(b.categoryId)) {
      conts.set(b.categoryId, continuedBlock(b.categoryId, names.get(b.categoryId) ?? ''));
    }
  }
  const contList = [...conts.values()];
  const heights = measure.heights([...blocks, ...contList], columnWidth);
  const contHeight = new Map(contList.map((b, i) => [b.categoryId, heights[blocks.length + i]!]));

  const items: FitItem<PrintBlock>[] = blocks.map((block, i) => {
    const next = blocks[i + 1];
    const header = block.kind === 'section' || block.kind === 'category';
    return {
      block,
      height: heights[i]!,
      glue:
        block.kind === 'section'
          ? next !== undefined
          : block.kind === 'category' && next?.categoryId === block.categoryId,
      continued:
        header || block.categoryId === null
          ? null
          : {
              block: conts.get(block.categoryId)!,
              height: contHeight.get(block.categoryId)!,
            },
    };
  });

  const fit = fitColumns(items, columnCount, height);
  if (fit) {
    return {
      step,
      k,
      fits: true,
      columns: fit.columns,
      columnCount,
      columnWidth,
      columnHeight: fit.height,
    };
  }
  if (!force) return null;
  // No cabe ni a la escala mínima: se reparte con columnas de sobra (se sale de la hoja).
  const over = fitColumns(items, Number.MAX_SAFE_INTEGER, height) ?? {
    columns: [blocks],
    height,
  };
  return {
    step,
    k,
    fits: false,
    columns: over.columns,
    columnCount,
    columnWidth,
    columnHeight: height,
  };
}

/** Escalas de `from` a `to` (incluidas) en pasos de 0,01. */
function scales(from: number, to: number): number[] {
  const out: number[] = [];
  for (let h = Math.round(from * 100); h >= Math.round(to * 100); h--) out.push(h / 100);
  return out;
}

/**
 * Elige el paso y la escala: cada paso, de `k = 1` a `k_min`, y solo si el anterior no cabe
 * con ninguna. Último recurso: el paso 3 por debajo de `k_min`, hasta 0,30.
 */
export function choosePrintLayout(
  input: PrintMonthInput,
  zone: PrintZone,
  measure: PrintMeasure,
): PrintLayout {
  const candidates = compactCandidates(input);
  for (const step of [1, 2, 3] as const) {
    for (const k of scales(1, PRINT_K_MIN)) {
      const layout = tryLayout(input, zone, measure, step, k, candidates);
      if (layout) return layout;
    }
  }
  const last = scales(PRINT_K_MIN - 0.01, PRINT_K_LAST);
  for (const k of last) {
    const layout = tryLayout(input, zone, measure, 3, k, candidates);
    if (layout) return layout;
  }
  return tryLayout(input, zone, measure, 3, PRINT_K_LAST, candidates, true)!;
}

// ---------- Textos ----------

const ptFmt = new Intl.NumberFormat('es-ES', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** Tamaño impreso de la letra de los pagos con la escala `k`: "8,3" (11 px = 8,25 pt). */
export const printFontPt = (k: number): string => ptFmt.format(PRINT_FONT_PX * k * 0.75);

const STEP_TEXT: Record<PrintStep, string | null> = {
  1: null,
  2: 'nombres cortos en dos subcolumnas, nombres largos repetidos en una línea',
  3: 'nombres cortos en dos subcolumnas, nombres largos repetidos en una línea, superhuchas y grupos en una línea',
};

/** Parte derecha del pie: "Compactado: …" si hace falta y siempre el tamaño de la letra. */
export function printFooterRight(layout: Pick<PrintLayout, 'step' | 'k'>): string {
  const size = `letra de los pagos a ${printFontPt(layout.k)} pt`;
  const steps = STEP_TEXT[layout.step];
  return steps ? `Compactado: ${steps} · ${size}` : size[0]!.toUpperCase() + size.slice(1);
}

/** Aviso del último recurso (por debajo de `k_min`), o null. */
export function printSmallFontWarning(layout: Pick<PrintLayout, 'k'>): string | null {
  if (layout.k >= PRINT_K_MIN - EPS) return null;
  return `Este mes sale a ${printFontPt(layout.k)} pt, por debajo de lo cómodo para imprimir`;
}

const MONTHS_SHORT = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sept',
  'oct',
  'nov',
  'dic',
];

/** Parte izquierda del pie: "Exportado el 9 dic 2026 · todos los pagos". */
export function printExportedText(date: Date = new Date()): string {
  return `Exportado el ${date.getDate()} ${MONTHS_SHORT[date.getMonth()]} ${date.getFullYear()} · todos los pagos`;
}

/** `document.title` mientras la hoja está abierta (nombre propuesto del fichero). */
export const printTitle = (ym: number): string =>
  `Cuentas ${Math.floor(ym / 100)}-${String(ym % 100).padStart(2, '0')}`;

/** Día con dos cifras ("04") o, si la fecha no es del mes `ym`, con su mes ("24/12"). */
export const printDay = (iso: string, ym: number): string =>
  ymOfDate(iso) === ym ? iso.slice(8, 10) : dayMonth(iso);

/** Importe sin "€" de una celda o una lista: "9,40", y los negativos con "+": "+9,99". */
export const printAmount = (amount: number): string =>
  amount < 0 ? `+${amountText(-amount)}` : amountText(amount);

/** Marca de forma del estado (para leerlo en blanco y negro): ● cobrado, ○ previsto, ■ interno. */
export const STATUS_SHAPE: Record<MovementStatus, string> = {
  cobrado: '●',
  previsto: '○',
  interno: '■',
};

/** "Hamburguesa Glovo ×3 · 27,45 €". */
export function repeatedTitle(block: {
  name: string;
  payments: readonly unknown[];
  total: number;
}) {
  return `${block.name} ×${block.payments.length} · ${eur(r2(block.total))}`;
}

/** Entrada de una lista de repetidos: "04 9,40"; previstos e internos con su marca. */
export function repeatedEntryText(p: Pick<PrintPayment, 'day' | 'amount' | 'status'>): string {
  const mark = p.status === 'cobrado' ? '' : `${STATUS_SHAPE[p.status]} `;
  return `${p.day} ${mark}${printAmount(p.amount)}`;
}

/** Entrada de una superhucha o grupo en lista: "Hucha vacuna Quasi (11/12) 4,50". */
export function groupEntryText(p: Pick<PrintPayment, 'concept' | 'amount' | 'status'>): string {
  const mark = p.status === 'cobrado' ? '' : `${STATUS_SHAPE[p.status]} `;
  return `${cleanPrintConcept(p.concept)} ${mark}${printAmount(p.amount)}`;
}
