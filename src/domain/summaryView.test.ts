import { describe, expect, it } from 'vitest';
import { computeSummary } from './budget';
import { planNewMonth } from './openMonth';
import { SEED_CATEGORIES, SEED_RECURRING, SEED_SETTINGS } from './seed';
import { carryMismatch, summaryTone } from './summaryView';
import type { BudgetMap, CalcMovement, Category, Recurring } from './types';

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

function summary(extra: CalcMovement[] = [], savings = 500) {
  const plan = planNewMonth({
    ym: 202612,
    settings: { ...SEED_SETTINGS, savings_default: savings },
    categories: cats,
    recurring: recs,
  });
  const budgets: BudgetMap = Object.fromEntries(plan.budgets.map((b) => [b.category_id, b]));
  return computeSummary(plan.month, cats, budgets, [...plan.movements, ...extra]);
}

describe('summaryTone · colores del resumen (spec 01 §3)', () => {
  it('plantilla Default: todo en verde (real = esperado, resto 16,89, ahorro 500)', () => {
    expect(summaryTone(summary(), 500)).toEqual({
      fijos: 'ok',
      opcionales: 'ok',
      ahorro: 'ok',
      resto: 'ok',
    });
  });

  it('120 € en Comer fuera (presupuesto 100): opcionales y resto (−3,11) en rojo', () => {
    const s = summary([{ category_id: 'fuera', amount: 120, status: 'cobrado' }]);
    expect(s.real.opcionales).toBe(467.5);
    expect(s.real.resto).toBe(-3.11);
    expect(summaryTone(s, 500)).toEqual({
      fijos: 'ok',
      opcionales: 'bad',
      ahorro: 'ok',
      resto: 'bad',
    });
  });

  it('un gasto de más en un fijo pone Fijos en rojo', () => {
    const s = summary([{ category_id: 'gato', amount: 10, status: 'cobrado' }]);
    expect(s.real.fijos).toBe(1432.85);
    expect(summaryTone(s, 500).fijos).toBe('bad');
  });

  it('ahorro: verde si el del mes es ≥ el ahorro por defecto', () => {
    expect(summaryTone(summary([], 300), 500).ahorro).toBe('bad');
    expect(summaryTone(summary([], 500), 500).ahorro).toBe('ok');
    expect(summaryTone(summary([], 600), 500).ahorro).toBe('ok');
  });

  it('resto exactamente 0 es verde', () => {
    // 16,89 de resto − 16,89 en Comer fuera por encima del presupuesto → 0
    const s = summary([{ category_id: 'fuera', amount: 116.89, status: 'cobrado' }]);
    expect(s.real.resto).toBe(0);
    expect(summaryTone(s, 500).resto).toBe('ok');
  });
});

describe('carryMismatch · aviso "Actualizar arrastre"', () => {
  it('sin mes anterior no hay aviso (el arrastre se puso a mano)', () => {
    expect(carryMismatch(134.38, null)).toBe(false);
  });

  it('coincide (también con ruido de coma flotante) → sin aviso', () => {
    expect(carryMismatch(16.89, 16.89)).toBe(false);
    expect(carryMismatch(0.3, 0.1 + 0.2)).toBe(false);
  });

  it('el mes anterior ahora termina en −3,11 y el arrastre era 16,89 → aviso', () => {
    expect(carryMismatch(16.89, -3.11)).toBe(true);
  });
});
