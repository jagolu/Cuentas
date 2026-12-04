import { describe, expect, it } from 'vitest';
import { categoryBudgetUpdates, categoryMonthBudget, planNewMonth } from './openMonth';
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
  month_id: null,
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
  initial_status: 'previsto',
  jar_group: null,
  deferred: false,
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
      first_movement_id: null,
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

  it('cada recurrente nace con su estado: previsto, cobrado o interno (punto azul)', () => {
    const p = planNewMonth({
      ym: 202612,
      settings: { base_income: 2393, savings_default: 0 },
      categories: [category('gato', 110)],
      recurring: [
        rec('Pipeta', 'gato', 19.5, { sort: 1 }),
        rec('Vacuna', 'gato', 4.5, { sort: 2, initial_status: 'interno', jar_group: 'Mascotas' }),
        rec('Pienso', 'gato', 36, { sort: 3, initial_status: 'cobrado', jar_group: 'Mascotas' }),
      ],
    });
    expect(p.movements.map((m) => [m.concept, m.status])).toEqual([
      ['Pipeta', 'previsto'],
      ['Vacuna', 'interno'],
      ['Pienso', 'cobrado'],
    ]);
    // El estado al nacer no cambia el presupuesto: 19,50 + 4,50 + 36 = 60 < 110.
    expect(p.budgets).toEqual([{ category_id: 'gato', original: 110, prevision: 110 }]);
  });
});

describe('categoryMonthBudget', () => {
  it('Cafés 30 € sin recurrentes → original 30, previsto 30', () => {
    expect(categoryMonthBudget(category('cafes', 30), [])).toEqual({ original: 30, prevision: 30 });
  });

  it('Común 0 € con recurrentes 450 + 120,50 → original 570,50, previsto 0', () => {
    const recs = [rec('alquiler', 'comun', 450), rec('luz', 'comun', 120.5)];
    expect(categoryMonthBudget(category('comun', 0), recs)).toEqual({
      original: 570.5,
      prevision: 0,
    });
  });

  it('ignora recurrentes inactivos y de otras categorías', () => {
    const recs = [
      rec('a', 'cafes', 50, { active: false }),
      rec('b', 'otra', 80),
      rec('c', 'cafes', 20),
    ];
    expect(categoryMonthBudget(category('cafes', 30), recs)).toEqual({
      original: 30,
      prevision: 30,
    });
  });
});

describe('categoryBudgetUpdates · cambiar el presupuesto en Ajustes', () => {
  const months = [
    { id: 'm11', ym: 202611, closed: false },
    { id: 'm12', ym: 202612, closed: false },
    { id: 'm02', ym: 202702, closed: true },
    { id: 'm01', ym: 202701, closed: false },
  ];

  it('Cafés de 30 a 45 en dic 2026: cambia dic y ene, no nov ni feb (cerrado)', () => {
    expect(categoryBudgetUpdates(category('cafes', 45), [], months, 202612)).toEqual([
      { month_id: 'm12', values: { original: 45, prevision: 45 } },
      { month_id: 'm01', values: { original: 45, prevision: 45 } },
    ]);
  });

  it('el original no baja de la suma de recurrentes', () => {
    const recs = [rec('netflix', 'subs', 17.99)];
    expect(categoryBudgetUpdates(category('subs', 10), recs, months, 202612)[0]).toEqual({
      month_id: 'm12',
      values: { original: 17.99, prevision: 10 },
    });
  });

  it('una categoría inactiva no se propaga', () => {
    expect(categoryBudgetUpdates(category('viejo', 45, false), [], months, 202612)).toEqual([]);
  });
});
