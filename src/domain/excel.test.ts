// Casos de la spec 06: números reales del Excel. Portado de docs/reference/logic.test.mjs.
// El caso E (importes) está en money.test.ts.
import { describe, expect, it } from 'vitest';
import { computeCategories, computeSummary } from './budget';
import { installmentNumber } from './installments';
import { r2 } from './money';
import { ymAdd } from './month';
import { planNewMonth } from './openMonth';
import { SEED_CATEGORIES, SEED_RECURRING, SEED_SETTINGS } from './seed';
import type {
  BudgetMap,
  CalcCategory,
  Category,
  CalcMovement,
  MovementStatus,
  Recurring,
} from './types';

const cats: Category[] = SEED_CATEGORIES.map(({ key, ...c }) => ({
  ...c,
  id: key,
  active: true,
  month_id: null,
}));
const recs: Recurring[] = SEED_RECURRING.map(({ cat, ...r }, i) => ({
  ...r,
  id: `r${i}`,
  category_id: cat,
  active: true,
}));

function openMonth(ym: number, opts: { savings?: number; carry?: number } = {}) {
  const plan = planNewMonth({
    ym,
    settings: { ...SEED_SETTINGS, savings_default: opts.savings ?? SEED_SETTINGS.savings_default },
    categories: cats,
    recurring: recs,
    previousResto: opts.carry ?? 0,
  });
  const budgetsMap: BudgetMap = Object.fromEntries(plan.budgets.map((b) => [b.category_id, b]));
  return { ...plan, budgetsMap };
}

describe('A · Plantilla Default sin movimientos extra', () => {
  it('Expected y Reality coinciden con el Excel', () => {
    const m = openMonth(202612);
    const s = computeSummary(m.month, cats, m.budgetsMap, m.movements);
    expect(s.expected.fijos).toBe(1428.61); // U101 / V9
    expect(s.expected.opcionales).toBe(447.5); // U100 / V11
    expect(s.real.fijos).toBe(1428.61); // V19
    expect(s.real.opcionales).toBe(447.5); // V21
    expect(s.real.resto).toBe(16.89); // V25
    expect(s.toMainAccount).toBe(1535); // H8 Caixa
    expect(s.pct.ahorro).toBe(20.89); // P5
    expect(s.rows.find((r) => r.id === 'gato')!.remaining).toBe(5.76); // R70
  });
});

describe('B · Contadores de huchas', () => {
  it('diciembre 2026', () => {
    const concepts = openMonth(202612).movements.map((x) => x.concept);
    expect(concepts).toEqual(
      expect.arrayContaining([
        'Hucha vacuna Quasi (12/12)',
        'Hucha vacuna Termi (3/12)',
        'Hucha pipeta trimestral (2/3)',
        'Hucha pienso (1/2)',
        'Amazon (12/12)',
        'Furbo (4/12)',
        'Crunchyroll (7/12)',
      ]),
    );
  });

  it('enero 2027', () => {
    const concepts = openMonth(202701).movements.map((x) => x.concept);
    expect(concepts).toEqual(
      expect.arrayContaining(['Hucha vacuna Quasi (1/12)', 'Hucha pienso (2/2)']),
    );
  });

  it('antes del inicio también cicla', () => {
    expect(installmentNumber(202611, 202612, 2)).toBe(2);
    expect(ymAdd(202612, 1)).toBe(202701);
  });
});

describe('C · Bolsas compartidas', () => {
  const pair: CalcCategory[] = [
    { id: 'a', grp: 'opcional', pool: 'x' },
    { id: 'b', grp: 'opcional', pool: 'x' },
  ];
  const remainingOf = (pA: number, pB: number, sA: number, sB: number) => {
    const b: BudgetMap = { a: { original: pA, prevision: pA }, b: { original: pB, prevision: pB } };
    const m: CalcMovement[] = [
      { category_id: 'a', amount: sA, status: 'cobrado' },
      { category_id: 'b', amount: sB, status: 'cobrado' },
    ];
    return computeCategories(pair, b, m).rows.map((r) => r.remaining);
  };

  it.each([
    [100, 30, 50, 10, 50, 20],
    [100, 30, 120, 0, 0, 10],
    [100, 30, 20, 50, 60, 0],
    [100, 30, 120, 40, 0, 0],
  ])('prev %d/%d, gasto %d/%d → remaining %d/%d', (pA, pB, sA, sB, rA, rB) => {
    expect(remainingOf(pA, pB, sA, sB)).toEqual([rA, rB]);
  });

  // Fórmulas IFS de B51/F51 del Excel, transcritas tal cual
  function sheetPair(sA: number, sB: number, pA: number, pB: number): [number, number] {
    if (sA + sB <= pA + pB) {
      let a = 0;
      let b = 0;
      if (sB <= pB && sA <= pA) {
        a = pA - sA;
        b = pB - sB;
      } else if (sB <= pB && sA > pA) {
        a = 0;
        b = pB - sB + (pA - sA);
      } else if (sB > pB && sA <= pA) {
        a = pA - sA + (pB - sB);
        b = 0;
      }
      // + 0 convierte -0 en 0 (toEqual los distingue y el Excel no).
      return [r2(a) + 0, r2(b) + 0];
    }
    return [0, 0];
  }

  it('igual que las fórmulas IFS del Excel (5000 casos aleatorios)', () => {
    const rnd = (max: number) => Math.round(Math.random() * max * 100) / 100;
    for (let i = 0; i < 5000; i++) {
      const pA = rnd(150);
      const pB = rnd(80);
      const sA = rnd(200) - 20;
      const sB = rnd(120) - 20;
      expect(remainingOf(pA, pB, sA, sB), JSON.stringify({ pA, pB, sA, sB })).toEqual(
        sheetPair(sA, sB, pA, pB),
      );
    }
  });
});

describe('D · Diciembre 2026 real (Gastos_202612)', () => {
  it('Resto = −57,68 como en el Excel', () => {
    const m = openMonth(202612, { savings: 300, carry: 134.38 }); // resto de noviembre
    const mv: CalcMovement[] = m.movements
      .filter((x) => x.concept !== 'Ahorro por si acaso') // en dic. se quitó
      .map((x) =>
        x.concept === 'Gasto común Caixa' ? { ...x, amount: 448, status: 'cobrado' as const } : x,
      );
    const add = (cat: string, amounts: number[], status: MovementStatus = 'cobrado') =>
      amounts.forEach((amount) => mv.push({ category_id: cat, amount, status }));
    add('jueguitos', [112.96, 55.17, 50.97, 7]);
    add('javiotros', [21.78, 8.99, -44.99, 44.99, -36.99, 37]);
    add('fuera', [15.95, 3.27, 2.63]);
    add('cafes', [1, 1.89, 1.6, 2, 2]);
    add('ajustes', [-200, -5.44, -350, -50, 96, 55.06, -55.06]);
    add('ajustes', [150, 300], 'previsto');
    add('necesarios', [-999, -383, -153.51, 1535.51, -100, 100.19, 146, -56, -23.97, 3]);
    add('necesarios', [61.54], 'previsto');
    add('inutiles', [7.15, 50.71, -100, 32.56, 29.69, 115.86, 49.99, 24.07, 11.99, 50]);
    add('inutiles', [-10], 'previsto');
    add('gato', [19.5], 'previsto'); // pipeta noviembre
    add('mensO', [1.99]);

    const s = computeSummary(m.month, cats, m.budgetsMap, mv);
    expect(s.real.opcionales).toBe(738.39); // V21
    expect(r2(s.real.fijos - s.carry)).toBe(1412.29); // V19 (el Excel mete el arrastre en Fijos)
    expect(s.real.resto).toBe(-57.68); // V25
    expect(s.pools['Javi']!.extra).toBe(126.88); // G51 "EXTRA-->126,88"
  });
});
