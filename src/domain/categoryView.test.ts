import { describe, expect, it } from 'vitest';
import { computeCategories } from './budget';
import { categoryBar, categoryNote, dayMonth, movementAmountText } from './categoryView';
import type { CalcCategory, CategoryCalc } from './types';

const row = (c: Partial<CategoryCalc>): CategoryCalc => ({
  original: 0,
  prevision: 0,
  spent: 0,
  pending: 0,
  remaining: 0,
  extra: 0,
  covered: 0,
  total: 0,
  ...c,
});

// Bolsa "Javi" de la spec 06 C: prev A 100, prev B 30.
function pool(spentA: number, spentB: number) {
  const cats: CalcCategory[] = [
    { id: 'A', grp: 'opcional', budget: 100, pool: 'Javi' },
    { id: 'B', grp: 'opcional', budget: 30, pool: 'Javi' },
  ];
  const budgets = { A: { original: 100, prevision: 100 }, B: { original: 30, prevision: 30 } };
  const mov = [
    { category_id: 'A', amount: spentA, status: 'cobrado' as const },
    { category_id: 'B', amount: spentB, status: 'cobrado' as const },
  ];
  const { rows } = computeCategories(cats, budgets, mov);
  return { A: rows[0]!, B: rows[1]! };
}

describe('categoryBar', () => {
  it('Gato (110, gastado 104,24): parte sólida y 5,76 rayados sobre 110', () => {
    const b = categoryBar(
      row({ original: 110, prevision: 110, spent: 104.24, remaining: 5.76, total: 110 }),
    );
    expect(b.tone).toBe('ok');
    expect(b.spent).toBeCloseTo(104.24 / 110, 6);
    expect(b.remaining).toBeCloseTo(5.76 / 110, 6);
  });

  it('sin gastar: todo rayado', () => {
    expect(categoryBar(row({ original: 30, prevision: 30, remaining: 30, total: 30 }))).toEqual({
      spent: 0,
      remaining: 1,
      tone: 'ok',
    });
  });

  it('con EXTRA la barra va llena y en rojo (120 sobre 100)', () => {
    expect(
      categoryBar(row({ original: 100, prevision: 100, spent: 120, extra: 20, total: 120 })),
    ).toEqual({ spent: 1, remaining: 0, tone: 'extra' });
  });

  it('se pasa pero lo cubre la bolsa: tono covered (A 20 / B 50)', () => {
    const { B } = pool(20, 50);
    expect(B.covered).toBe(20);
    expect(categoryBar(B)).toEqual({ spent: 1, remaining: 0, tone: 'covered' });
  });

  it('presupuesto 0 y nada gastado: barra vacía', () => {
    expect(categoryBar(row({}))).toEqual({ spent: 0, remaining: 0, tone: 'ok' });
  });

  it('devoluciones (gastado negativo): no pinta parte sólida', () => {
    const b = categoryBar(
      row({ original: 50, prevision: 50, spent: -10, remaining: 60, total: 50 }),
    );
    expect(b.spent).toBe(0);
    expect(b.remaining).toBe(1);
  });

  it('una categoría de pura suma de recurrentes (sin remaining) va llena al gastar lo previsto', () => {
    const b = categoryBar(row({ original: 448, prevision: 0, spent: 448, total: 448 }));
    expect(b).toEqual({ spent: 1, remaining: 0, tone: 'ok' });
  });
});

describe('categoryNote', () => {
  it('normal: gastado y quedan previstos', () => {
    expect(categoryNote(row({ spent: 104.24, remaining: 5.76 }))).toEqual({
      kind: 'normal',
      spent: 104.24,
      remaining: 5.76,
    });
  });

  it('EXTRA +20 tiene prioridad', () => {
    expect(categoryNote(row({ spent: 120, extra: 20 }))).toEqual({
      kind: 'extra',
      spent: 120,
      extra: 20,
    });
  });

  it('bolsa: A 120 / B 0 → A se pasa 20 y lo cubre B (le quedan 10)', () => {
    const { A, B } = pool(120, 0);
    expect(categoryNote(A)).toEqual({ kind: 'covered', spent: 120, covered: 20 });
    expect(categoryNote(B)).toEqual({ kind: 'normal', spent: 0, remaining: 10 });
  });

  it('bolsa desbordada: A 120 / B 40 → EXTRA de la bolsa 30 (160 − 130): A 20 y B 10', () => {
    const { A, B } = pool(120, 40);
    expect(categoryNote(A)).toEqual({ kind: 'extra', spent: 120, extra: 20 });
    expect(categoryNote(B)).toEqual({ kind: 'extra', spent: 40, extra: 10 });
  });
});

describe('movementAmountText', () => {
  it('gasto normal; ingreso o devolución con "+"', () => {
    expect(movementAmountText(49.99)).toBe('49,99 €');
    expect(movementAmountText(-8)).toBe('+8,00 €');
    expect(movementAmountText(-1234.5)).toBe('+1.234,50 €');
  });
});

describe('dayMonth', () => {
  it('fecha ISO → "03/12"', () => {
    expect(dayMonth('2026-12-03')).toBe('03/12');
    expect(dayMonth('2027-01-31')).toBe('31/01');
  });
});
