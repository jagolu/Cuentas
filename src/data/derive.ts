// Cálculos sobre filas ya cargadas, compartidos por todas las implementaciones de Repo.
import {
  byMovementOrder,
  categoriesForMonth,
  computeSummary,
  r2,
  toBudgetMap,
  visibleCategories,
} from '../domain';
import type { Category, Month, MonthBudget, Movement, NewMonth } from '../domain';
import type { HistoryEntry, MonthData, MonthOverrides } from './Repo';

/** El mes del plan con las correcciones de la vista previa (redondeadas) aplicadas. */
export function applyOverrides(month: NewMonth, o: MonthOverrides): NewMonth {
  return {
    ...month,
    base_income: o.base_income === undefined ? month.base_income : r2(o.base_income),
    savings: o.savings === undefined ? month.savings : r2(o.savings),
    carry_over: o.carry_over === undefined ? month.carry_over : r2(o.carry_over),
  };
}

export function byDateThenCreated(a: Movement, b: Movement): number {
  return a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at);
}

/** Datos y resumen de un mes a partir de sus filas (presupuestos y movimientos solo de ese mes). */
export function buildMonthData(
  month: Month,
  allCategories: readonly Category[],
  budgets: readonly MonthBudget[],
  movements: readonly Movement[],
): MonthData {
  const categories = visibleCategories(
    categoriesForMonth(allCategories, month.id),
    budgets,
    movements,
  );
  const sorted = movements.slice().sort(byMovementOrder);
  return {
    categories,
    budgets: budgets.slice(),
    movements: sorted,
    summary: computeSummary(month, categories, toBudgetMap(budgets), sorted),
  };
}

/** Histórico en bloque: agrupa las filas por mes y calcula cada resumen. Del más reciente al más antiguo. */
export function buildHistory(
  months: readonly Month[],
  categories: readonly Category[],
  budgets: readonly MonthBudget[],
  movements: readonly Movement[],
): HistoryEntry[] {
  const budgetsBy = groupBy(budgets, (b) => b.month_id);
  const movementsBy = groupBy(movements, (m) => m.month_id);
  return months
    .slice()
    .sort((a, b) => b.ym - a.ym)
    .map((month) => ({
      month,
      // Con los datos borrados (spec 08), el resumen es el que se guardó.
      summary:
        month.snapshot ??
        buildMonthData(
          month,
          categories,
          budgetsBy.get(month.id) ?? [],
          movementsBy.get(month.id) ?? [],
        ).summary,
    }));
}

/** Mes existente más reciente anterior a `ym`, o null. */
export function previousMonth(months: readonly Month[], ym: number): Month | null {
  let prev: Month | null = null;
  for (const m of months) if (m.ym < ym && (!prev || m.ym > prev.ym)) prev = m;
  return prev;
}

function groupBy<T>(items: readonly T[], key: (t: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const list = map.get(k);
    if (list) list.push(item);
    else map.set(k, [item]);
  }
  return map;
}
