import { describe, expect, it } from 'vitest';
import { planNewMonth } from './openMonth';
import { previewPlan } from './preview';
import { SEED_CATEGORIES, SEED_RECURRING, SEED_SETTINGS } from './seed';
import type { Category, Recurring } from './types';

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

const plan = (previousResto = 0) =>
  planNewMonth({
    ym: 202612,
    settings: SEED_SETTINGS,
    categories: cats,
    recurring: recs,
    previousResto,
  });

describe('previewPlan · vista previa de "Abrir mes"', () => {
  it('plantilla Default sin arrastre: 18 recurrentes y resto 16,89 (caso A)', () => {
    const p = previewPlan(plan(), cats);
    expect(p.recurringCount).toBe(18);
    expect(p.recurringTotal).toBe(1510.35);
    expect(p.expected).toEqual({ fijos: 1428.61, opcionales: 447.5, ahorro: 500, resto: 16.89 });
    expect(p.expectedSpend).toBe(1876.11);
    expect(p.base).toBe(2393);
    expect(p.carryOver).toBe(0);
    expect(p.restoAtOpen).toBe(16.89);
  });

  it('el arrastre del mes anterior suma al resto al abrir, no al esperado', () => {
    const p = previewPlan(plan(134.38), cats);
    expect(p.carryOver).toBe(134.38);
    expect(p.expected.resto).toBe(16.89);
    expect(p.restoAtOpen).toBe(151.27);
  });

  it('aplica las correcciones de la vista previa (ahorro 300 y arrastre −3,11)', () => {
    const p = previewPlan(plan(134.38), cats, { savings: 300, carry_over: -3.114 });
    expect(p.carryOver).toBe(-3.11);
    expect(p.expected.ahorro).toBe(300);
    expect(p.expected.resto).toBe(216.89);
    expect(p.restoAtOpen).toBe(213.78);
  });

  it('una corrección de la base cambia esperado y resto', () => {
    const p = previewPlan(plan(), cats, { base_income: 2400 });
    expect(p.base).toBe(2400);
    expect(p.restoAtOpen).toBe(23.89);
  });

  it('los abonos de deudas se cuentan aparte de los recurrentes', () => {
    const p = previewPlan(
      planNewMonth({
        ym: 202612,
        settings: SEED_SETTINGS,
        categories: cats,
        recurring: recs,
        debts: [
          {
            id: 'carlos',
            name: 'Carlos',
            direction: 'me_deben',
            total: 600,
            category_id: 'ajustes',
            recurring_id: null,
            note: '',
            closed: false,
            sort: 0,
          },
        ],
        debtPayments: [
          { id: 'p1', debt_id: 'carlos', ym: 202612, amount: 50, status: 'pendiente', concept: '' },
        ],
      }),
      cats,
    );
    expect(p.recurringCount).toBe(18);
    expect(p.recurringTotal).toBe(1510.35);
    expect(p.debtCount).toBe(1);
    expect(p.debtTotal).toBe(-50);
    // El ingreso de 50 € del abono sube el resto al abrir: 16,89 + 50.
    expect(p.restoAtOpen).toBe(66.89);
  });

  it('sin categorías ni recurrentes: todo a cero salvo base y ahorro', () => {
    const empty = planNewMonth({
      ym: 202612,
      settings: SEED_SETTINGS,
      categories: [],
      recurring: [],
    });
    const p = previewPlan(empty, []);
    expect(p.recurringCount).toBe(0);
    expect(p.recurringTotal).toBe(0);
    expect(p.expectedSpend).toBe(0);
    expect(p.restoAtOpen).toBe(1893);
  });
});
