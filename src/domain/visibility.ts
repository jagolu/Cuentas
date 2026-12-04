// Qué categorías se muestran en un mes (spec 02, "Reglas").
import type { BudgetMap, Category, Movement, MonthBudget } from './types';

/** Presupuestos del mes indexados por `category_id`, tal como los esperan los cálculos. */
export function toBudgetMap(budgets: readonly MonthBudget[]): BudgetMap {
  const map: BudgetMap = {};
  for (const b of budgets) map[b.category_id] = { original: b.original, prevision: b.prevision };
  return map;
}

/** Categorías de siempre: sin las que son solo de un mes (las que se ven en Ajustes). */
export function permanentCategories<C extends Pick<Category, 'month_id'>>(
  categories: readonly C[],
): C[] {
  return categories.filter((c) => c.month_id == null);
}

/** Las de siempre más las que son solo de ese mes; las de otros meses se quedan fuera. */
export function categoriesForMonth<C extends Pick<Category, 'month_id'>>(
  categories: readonly C[],
  monthId: string,
): C[] {
  return categories.filter((c) => c.month_id == null || c.month_id === monthId);
}

/**
 * Las activas más las inactivas que tengan presupuesto (distinto de 0) o movimientos en el mes,
 * ordenadas por `sort` y luego por nombre.
 */
export function visibleCategories<C extends Pick<Category, 'id' | 'name' | 'sort' | 'active'>>(
  categories: readonly C[],
  budgets: readonly Pick<MonthBudget, 'category_id' | 'original' | 'prevision'>[],
  movements: readonly Pick<Movement, 'category_id'>[],
): C[] {
  const withBudget = new Set(
    budgets.filter((b) => b.original !== 0 || b.prevision !== 0).map((b) => b.category_id),
  );
  const withMovements = new Set(movements.map((m) => m.category_id));
  return categories
    .filter((c) => c.active || withBudget.has(c.id) || withMovements.has(c.id))
    .sort(bySortThenName);
}

export function bySortThenName(
  a: Pick<Category, 'sort' | 'name'>,
  b: Pick<Category, 'sort' | 'name'>,
): number {
  return a.sort - b.sort || a.name.localeCompare(b.name, 'es');
}
