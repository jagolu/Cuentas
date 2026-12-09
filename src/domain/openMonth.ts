// Abrir un mes nuevo. Portado de docs/reference/logic.js.
import { debtMovementAmount, debtPaymentConcept } from './atrasos';
import type { Debt, DebtPayment } from './atrasos';
import { recurringConcept } from './installments';
import { r2, sumBy } from './money';
import { ymFirstDay } from './month';
import type {
  BudgetValues,
  Category,
  Month,
  MonthPlan,
  NewMovement,
  Recurring,
  Settings,
} from './types';

/**
 * Presupuesto de una categoría en un mes según su configuración.
 * original: lo que se espera gastar en total (para "Expected") = max(budget, Σ recurrentes activos).
 * prevision: solo el presupuesto "libre" de la categoría. Las categorías que son pura suma
 * de recurrentes (Común, Mensualidades…) no tienen línea "(PREV)", igual que en el Excel.
 */
export function categoryMonthBudget(
  category: Pick<Category, 'id' | 'budget'>,
  recurring: readonly Recurring[],
): BudgetValues {
  const recSum = sumBy(
    recurring.filter((r) => r.active !== false && r.category_id === category.id),
    (r) => r.amount,
  );
  const budget = r2(Number(category.budget) || 0);
  return { original: r2(Math.max(budget, recSum)), prevision: budget };
}

/**
 * Al cambiar el presupuesto mensual de una categoría en Ajustes, a qué meses ya abiertos se
 * aplica: desde `fromYm` (el mes actual) en adelante y sin tocar los cerrados. Los meses
 * anteriores conservan sus valores. Las categorías inactivas no se propagan.
 */
export function categoryBudgetUpdates(
  category: Pick<Category, 'id' | 'budget' | 'active'>,
  recurring: readonly Recurring[],
  months: readonly Pick<Month, 'id' | 'ym' | 'closed'>[],
  fromYm: number,
): { month_id: string; values: BudgetValues }[] {
  if (!category.active) return [];
  const values = categoryMonthBudget(category, recurring);
  return months
    .filter((m) => m.ym >= fromYm && !m.closed)
    .sort((a, b) => a.ym - b.ym)
    .map((m) => ({ month_id: m.id, values }));
}

export interface PlanNewMonthInput {
  ym: number;
  settings: Pick<Settings, 'base_income' | 'savings_default'>;
  categories: readonly Category[];
  recurring: readonly Recurring[];
  /** `real.resto` del mes existente más reciente anterior a `ym`; 0 si no hay. */
  previousResto?: number;
  /** Deudas y abonos: los pendientes de `ym` entran como previstos (spec 07 §5). */
  debts?: readonly Debt[];
  debtPayments?: readonly DebtPayment[];
}

/** Devuelve lo que hay que insertar: el mes, sus presupuestos y los movimientos previstos. */
export function planNewMonth({
  ym,
  settings,
  categories,
  recurring,
  previousResto = 0,
  debts = [],
  debtPayments = [],
}: PlanNewMonthInput): MonthPlan {
  // Las categorías de un mes concreto no se copian a los meses nuevos.
  const active = categories.filter((c) => c.active !== false && c.month_id == null);
  const activeIds = new Set(active.map((c) => c.id));
  const recs = recurring.filter((r) => r.active !== false && activeIds.has(r.category_id));

  const month = {
    ym,
    base_income: r2(settings.base_income),
    savings: r2(settings.savings_default),
    carry_over: r2(previousResto),
    closed: false,
    first_movement_id: null,
  };

  const budgets = active.map((c) => ({ category_id: c.id, ...categoryMonthBudget(c, recs) }));

  const date = ymFirstDay(ym);
  // Huchas que pagan una deuda abierta (spec 07 §9.2): su cuota se enlaza al primer abono
  // pendiente del mes (en el orden de `debtPayments`: mes y creación).
  const jarPayment = new Map<string, string>();
  for (const d of debts) {
    if (d.closed || !d.recurring_id || jarPayment.has(d.recurring_id)) continue;
    const p = debtPayments.find(
      (x) => x.debt_id === d.id && x.ym === ym && x.status === 'pendiente',
    );
    if (p) jarPayment.set(d.recurring_id, p.id);
  }
  const movements: NewMovement[] = recs
    .slice()
    .sort((a, b) => (a.sort || 0) - (b.sort || 0))
    .map((r) => ({
      category_id: r.category_id,
      date,
      amount: r2(r.amount),
      concept: recurringConcept(r, ym),
      // Lo normal es que nazca previsto; las huchas internas pueden nacer cobradas o internas.
      status: r.initial_status ?? 'previsto',
      recurring_id: r.id,
      debt_payment_id: jarPayment.get(r.id) ?? null,
    }));

  // Abonos pendientes del mes, de deudas abiertas con una categoría que exista. Las que se pagan
  // con una hucha no tienen categoría: sus abonos entran como cuotas de la hucha.
  const categoryIds = new Set(categories.map((c) => c.id));
  const debtById = new Map(
    debts
      .filter(
        (d) =>
          !d.closed && !d.recurring_id && d.category_id !== null && categoryIds.has(d.category_id),
      )
      .map((d) => [d.id, d]),
  );
  for (const p of debtPayments) {
    const debt = debtById.get(p.debt_id);
    if (!debt || !debt.category_id || p.ym !== ym || p.status !== 'pendiente') continue;
    movements.push({
      category_id: debt.category_id,
      date,
      amount: debtMovementAmount(debt.direction, p.amount),
      concept: debtPaymentConcept(debt, p),
      status: 'previsto',
      recurring_id: null,
      debt_payment_id: p.id,
    });
  }

  return { month, budgets, movements };
}
