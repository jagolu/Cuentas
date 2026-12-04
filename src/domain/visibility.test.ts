import { describe, expect, it } from 'vitest';
import {
  categoriesForMonth,
  permanentCategories,
  toBudgetMap,
  visibleCategories,
} from './visibility';
import type { Category, MonthBudget } from './types';

const category = (id: string, active: boolean, sort = 0): Category => ({
  id,
  name: id,
  grp: 'fijo',
  budget: 0,
  pool: null,
  external: false,
  sort,
  active,
  month_id: null,
});
const budget = (category_id: string, original: number, prevision: number): MonthBudget => ({
  month_id: 'm',
  category_id,
  original,
  prevision,
});

describe('visibleCategories', () => {
  const cats = [
    category('activa', true, 3),
    category('inactiva-con-presupuesto', false, 1),
    category('inactiva-con-movimiento', false, 2),
    category('inactiva-vacia', false, 0),
    category('inactiva-presupuesto-cero', false, 4),
  ];

  it('muestra las activas y las inactivas con presupuesto o movimientos, en orden', () => {
    const visible = visibleCategories(
      cats,
      [budget('inactiva-con-presupuesto', 50, 0), budget('inactiva-presupuesto-cero', 0, 0)],
      [{ category_id: 'inactiva-con-movimiento' }],
    );
    expect(visible.map((c) => c.id)).toEqual([
      'inactiva-con-presupuesto',
      'inactiva-con-movimiento',
      'activa',
    ]);
  });

  it('una inactiva con solo prevision distinta de 0 también se ve', () => {
    const visible = visibleCategories(cats, [budget('inactiva-vacia', 0, 12.5)], []);
    expect(visible.map((c) => c.id)).toContain('inactiva-vacia');
  });
});

describe('categorías del mes', () => {
  const cats = [
    category('siempre', true),
    { ...category('viaje-dic', true), month_id: 'dic' },
    { ...category('viaje-ene', true), month_id: 'ene' },
  ];

  it('categoriesForMonth deja las de siempre y solo las de ese mes', () => {
    expect(categoriesForMonth(cats, 'dic').map((c) => c.id)).toEqual(['siempre', 'viaje-dic']);
  });

  it('permanentCategories quita todas las de un mes', () => {
    expect(permanentCategories(cats).map((c) => c.id)).toEqual(['siempre']);
  });
});

describe('toBudgetMap', () => {
  it('indexa por category_id con original y prevision', () => {
    expect(toBudgetMap([budget('a', 100, 80), budget('b', 0, 0)])).toEqual({
      a: { original: 100, prevision: 80 },
      b: { original: 0, prevision: 0 },
    });
  });
});
