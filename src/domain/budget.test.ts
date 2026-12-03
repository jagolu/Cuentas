import { describe, expect, it } from 'vitest';
import { computeCategories, computeSummary } from './budget';
import { r2 } from './money';
import type { BudgetMap, CalcCategory, CalcMovement } from './types';

const cat = (id: string, extra: Partial<CalcCategory> = {}): CalcCategory => ({
  id,
  grp: 'opcional',
  budget: 0,
  pool: null,
  external: false,
  ...extra,
});
const mv = (category_id: string, amount: number, status: 'previsto' | 'cobrado' = 'cobrado') => ({
  category_id,
  amount,
  status,
});

describe('computeCategories · sin bolsa', () => {
  it('con presupuesto: remaining = prevision − spent y total = spent + remaining', () => {
    const { rows } = computeCategories(
      [cat('a', { budget: 100 })],
      { a: { original: 100, prevision: 100 } },
      [mv('a', 20), mv('a', 10, 'previsto')],
    );
    const a = rows[0]!;
    expect(a.spent).toBe(30);
    expect(a.pending).toBe(10);
    expect(a.remaining).toBe(70);
    expect(a.total).toBe(100);
    expect(a.extra).toBe(0);
  });

  it('si se pasa: remaining 0 y extra sobre el original', () => {
    const { rows } = computeCategories(
      [cat('a', { budget: 100 })],
      { a: { original: 100, prevision: 100 } },
      [mv('a', 120.5)],
    );
    expect(rows[0]!.remaining).toBe(0);
    expect(rows[0]!.extra).toBe(20.5);
    expect(rows[0]!.total).toBe(120.5);
  });

  it('prevision bajada a 0 con budget > 0: sigue sin remaining negativo', () => {
    const { rows } = computeCategories(
      [cat('a', { budget: 60 })],
      { a: { original: 60, prevision: 0 } },
      [mv('a', 20)],
    );
    expect(rows[0]!.remaining).toBe(0);
    expect(rows[0]!.total).toBe(20);
  });

  it('sin presupuesto propio: remaining 0 y total negativo si hay ingresos', () => {
    const { rows } = computeCategories(
      [cat('ajustes', { grp: 'fijo' })],
      { ajustes: { original: 0, prevision: 0 } },
      [mv('ajustes', -200), mv('ajustes', 55.06)],
    );
    expect(rows[0]!.remaining).toBe(0);
    expect(rows[0]!.total).toBe(-144.94);
  });

  it('sin fila de presupuesto se trata como 0/0', () => {
    const { rows } = computeCategories([cat('a')], {}, [mv('a', 5)]);
    expect(rows[0]!.original).toBe(0);
    expect(rows[0]!.prevision).toBe(0);
    expect(rows[0]!.total).toBe(5);
    expect(rows[0]!.extra).toBe(5);
  });
});

describe('computeCategories · bolsas', () => {
  const pool = [cat('a', { pool: 'x' }), cat('b', { pool: 'x' })];
  const budgets: BudgetMap = {
    a: { original: 100, prevision: 100 },
    b: { original: 50, prevision: 50 },
  };

  it('si una se pasa, se come lo que sobra a la otra', () => {
    const { rows, pools } = computeCategories(pool, budgets, [mv('a', 130), mv('b', 10)]);
    const [a, b] = rows;
    expect(a!.remaining).toBe(0);
    expect(a!.covered).toBe(30);
    expect(b!.remaining).toBe(10);
    expect(a!.total).toBe(130);
    expect(b!.total).toBe(20);
    expect(a!.extra).toBe(0);
    expect(pools['x']).toEqual({
      name: 'x',
      members: ['a', 'b'],
      prevision: 150,
      spent: 140,
      original: 150,
      extra: 0,
    });
  });

  it('si la bolsa entera se pasa: remaining 0 y el extra va a la que se pasa', () => {
    const { rows, pools } = computeCategories(pool, budgets, [mv('a', 130), mv('b', 40)]);
    expect(rows.map((r) => r.remaining)).toEqual([0, 0]);
    expect(rows.map((r) => r.extra)).toEqual([20, 0]);
    expect(pools['x']!.extra).toBe(20);
  });

  it('una bolsa puede mezclar fijo y opcional', () => {
    const mixed = [cat('n', { grp: 'fijo', pool: 'y' }), cat('i', { grp: 'opcional', pool: 'y' })];
    const { rows } = computeCategories(
      mixed,
      { n: { original: 200, prevision: 200 }, i: { original: 100, prevision: 100 } },
      [mv('n', 150), mv('i', 120)],
    );
    expect(rows.map((r) => r.remaining)).toEqual([30, 0]);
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
      return [r2(a), r2(b)];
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
      const b: BudgetMap = {
        a: { original: pA, prevision: pA },
        b: { original: pB, prevision: pB },
      };
      const m: CalcMovement[] = [mv('a', sA), mv('b', sB)];
      const { rows } = computeCategories(pool, b, m);
      const [ea, eb] = sheetPair(sA, sB, pA, pB);
      const ctx = JSON.stringify({ pA, pB, sA, sB });
      expect(rows[0]!.remaining, ctx).toBe(ea);
      expect(rows[1]!.remaining, ctx).toBe(eb);
    }
  });
});

describe('computeSummary', () => {
  it('calcula Expected, Real, porcentajes, cuenta principal y pendientes', () => {
    const cats = [
      cat('f', { grp: 'fijo', budget: 300 }),
      cat('o', { grp: 'opcional', budget: 100, external: true }),
    ];
    const budgets: BudgetMap = {
      f: { original: 300, prevision: 300 },
      o: { original: 100, prevision: 100 },
    };
    const s = computeSummary({ base_income: 1000, savings: 100, carry_over: 50 }, cats, budgets, [
      mv('f', 200),
      mv('f', 50, 'previsto'),
      mv('o', 150),
    ]);
    expect(s.expected).toEqual({ fijos: 300, opcionales: 100, ahorro: 100, resto: 500 });
    expect(s.real).toEqual({ fijos: 300, opcionales: 150, ahorro: 100, resto: 500 });
    expect(s.pct).toEqual({ fijos: 30, opcionales: 15, ahorro: 10 });
    expect(s.toMainAccount).toBe(850);
    expect(s.pendingTotal).toBe(50);
    expect(s.budgetLeft).toBe(50);
    expect(s.carry).toBe(50);
  });

  it('un arrastre negativo resta del resto', () => {
    const s = computeSummary({ base_income: 1000, savings: 0, carry_over: -120.5 }, [], {}, []);
    expect(s.real.resto).toBe(879.5);
    expect(s.expected.resto).toBe(1000);
  });

  it('con base 0 los porcentajes son 0', () => {
    const s = computeSummary({ base_income: 0, savings: 10, carry_over: 0 }, [], {}, []);
    expect(s.pct.ahorro).toBe(0);
  });
});
