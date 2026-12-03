import { describe, expect, it } from 'vitest';
import { planNewMonth } from './openMonth';
import type { Category, Recurring } from './types';

const category = (id: string, budget: number, active = true): Category => ({
  id,
  name: id,
  grp: 'opcional',
  budget,
  pool: null,
  external: false,
  sort: 0,
  active,
});
const rec = (
  id: string,
  category_id: string,
  amount: number,
  extra: Partial<Recurring> = {},
): Recurring => ({
  id,
  category_id,
  concept: id,
  amount,
  installments: null,
  start_ym: null,
  active: true,
  sort: 0,
  ...extra,
});

describe('planNewMonth', () => {
  const categories = [category('c1', 50), category('c2', 100), category('off', 30, false)];
  const recurring = [
    rec('Netflix', 'c1', 30, { sort: 2 }),
    rec('Hucha', 'c1', 40, { sort: 1, installments: 12, start_ym: 202610 }),
    rec('Baja', 'c2', 99, { active: false }),
    rec('DeInactiva', 'off', 10),
  ];
  const plan = planNewMonth({
    ym: 202612,
    settings: { base_income: 2393, savings_default: 200 },
    categories,
    recurring,
    previousResto: 134.38,
  });

  it('crea el mes con base, ahorro y arrastre', () => {
    expect(plan.month).toEqual({
      ym: 202612,
      base_income: 2393,
      savings: 200,
      carry_over: 134.38,
      closed: false,
    });
  });

  it('original = max(budget, Σ recurrentes) y prevision = budget, solo categorías activas', () => {
    expect(plan.budgets).toEqual([
      { category_id: 'c1', original: 70, prevision: 50 },
      { category_id: 'c2', original: 100, prevision: 100 },
    ]);
  });

  it('un previsto por recurrente activo, ordenado, el día 1 y con contador de hucha', () => {
    expect(plan.movements).toEqual([
      {
        category_id: 'c1',
        date: '2026-12-01',
        amount: 40,
        concept: 'Hucha (3/12)',
        status: 'previsto',
        recurring_id: 'Hucha',
      },
      {
        category_id: 'c1',
        date: '2026-12-01',
        amount: 30,
        concept: 'Netflix',
        status: 'previsto',
        recurring_id: 'Netflix',
      },
    ]);
  });

  it('sin mes anterior el arrastre es 0', () => {
    const p = planNewMonth({
      ym: 202701,
      settings: { base_income: 1, savings_default: 0 },
      categories,
      recurring,
    });
    expect(p.month.carry_over).toBe(0);
  });
});
