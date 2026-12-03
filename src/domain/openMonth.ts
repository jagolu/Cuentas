// Abrir un mes nuevo. Portado de docs/reference/logic.js.
import { recurringConcept } from './installments';
import { r2, sumBy } from './money';
import { ymFirstDay } from './month';
import type { Category, MonthPlan, Recurring, Settings } from './types';

export interface PlanNewMonthInput {
  ym: number;
  settings: Pick<Settings, 'base_income' | 'savings_default'>;
  categories: readonly Category[];
  recurring: readonly Recurring[];
  /** `real.resto` del mes existente más reciente anterior a `ym`; 0 si no hay. */
  previousResto?: number;
}

/** Devuelve lo que hay que insertar: el mes, sus presupuestos y los movimientos previstos. */
export function planNewMonth({
  ym,
  settings,
  categories,
  recurring,
  previousResto = 0,
}: PlanNewMonthInput): MonthPlan {
  const active = categories.filter((c) => c.active !== false);
  const activeIds = new Set(active.map((c) => c.id));
  const recs = recurring.filter((r) => r.active !== false && activeIds.has(r.category_id));

  const month = {
    ym,
    base_income: r2(settings.base_income),
    savings: r2(settings.savings_default),
    carry_over: r2(previousResto),
    closed: false,
  };

  const budgets = active.map((c) => {
    const recSum = sumBy(
      recs.filter((r) => r.category_id === c.id),
      (r) => r.amount,
    );
    // original: lo que se espera gastar en total (para "Expected").
    // prevision: solo el presupuesto "libre" de la categoría. Las categorías que son pura suma
    // de recurrentes (Común, Mensualidades…) no tienen línea "(PREV)", igual que en el Excel.
    const budget = r2(Number(c.budget) || 0);
    return { category_id: c.id, original: r2(Math.max(budget, recSum)), prevision: budget };
  });

  const date = ymFirstDay(ym);
  const movements = recs
    .slice()
    .sort((a, b) => (a.sort || 0) - (b.sort || 0))
    .map((r) => ({
      category_id: r.category_id,
      date,
      amount: r2(r.amount),
      concept: recurringConcept(r, ym),
      status: 'previsto' as const,
      recurring_id: r.id,
    }));

  return { month, budgets, movements };
}
