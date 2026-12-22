// Filas tal como las devuelve Supabase → tipos del dominio.
// Los `numeric(12,2)` pueden llegar como string: se normalizan siempre con num() (spec 02).
import { coverConcept, coverGroupName, groupAfterUncover, payGroupOf, r2 } from '../domain';
import type {
  Category,
  CoverInput,
  Debt,
  DebtDirection,
  DebtPayment,
  DebtPaymentStatus,
  ReplanResult,
  Group,
  JarLinkPlan,
  Month,
  MonthBudget,
  MonthPlan,
  MonthSnapshot,
  Movement,
  MovementStatus,
  Recurring,
  RepayPlan,
  Settings,
} from '../domain';
import { applyOverrides } from './derive';
import type { MonthOverrides } from './Repo';

export type Row = Record<string, unknown>;

/** Parámetros de la RPC `open_month` (migración 0002) a partir del plan del mes. */
export function openMonthArgs(plan: MonthPlan, overrides: MonthOverrides = {}) {
  const { ym, base_income, savings, carry_over } = applyOverrides(plan.month, overrides);
  return {
    p_month: { ym, base_income, savings, carry_over },
    p_budgets: plan.budgets,
    p_movements: plan.movements,
  };
}

/** Parámetros de la RPC `apply_debt_replan` (migración 0007) a partir de `domain/replan`. */
export function replanArgs(result: ReplanResult) {
  return {
    p_updated: result.updated,
    p_created: result.created,
    p_deleted: result.deletedIds,
  };
}

/**
 * Parámetros de la RPC `set_movement_covers` (migración 0018, spec 07 §8.6). `siblings`: los
 * movimientos de la categoría del gasto en su mes (para el nombre del grupo). Con `covers` vacío,
 * quitar el enlace.
 */
export function coversArgs(
  expense: Movement,
  siblings: readonly Movement[],
  covers: readonly (CoverInput & { debt: Pick<Debt, 'id' | 'name'> })[],
) {
  const existing = siblings.filter((m) => m.covers_movement_id === expense.id).map((m) => m.id);
  if (covers.length === 0) {
    return {
      p_movement: expense.id,
      p_covers: [],
      p_group: existing.length > 0 ? groupAfterUncover(siblings, expense, existing) : null,
    };
  }
  const taken = siblings
    .filter(
      (m) =>
        m.id !== expense.id &&
        !existing.includes(m.id) &&
        m.month_id === expense.month_id &&
        m.category_id === expense.category_id,
    )
    .flatMap((m) => payGroupOf(m) ?? []);
  return {
    p_movement: expense.id,
    p_covers: covers.map((c) => ({
      debt: c.debt.id,
      amount: r2(c.amount),
      concept: coverConcept(c.debt),
      payment_concept: expense.concept,
    })),
    p_group:
      payGroupOf(expense) ??
      coverGroupName(
        expense.concept,
        covers.map((c) => c.debt),
        taken,
      ),
  };
}

/** Parámetros de la RPC `repay_cover` (migración 0019, spec 07 §8.8) a partir de `domain/planRepay`. */
export function repayArgs(paymentId: string, plan: RepayPlan) {
  if (plan.kind === 'same') {
    return {
      p_payment: paymentId,
      p_date: plan.date,
      p_month: null,
      p_category: null,
      p_income_concept: null,
      p_offset_concept: null,
      p_group: null,
    };
  }
  return {
    p_payment: paymentId,
    p_date: plan.date,
    p_month: plan.month_id,
    p_category: plan.category_id,
    p_income_concept: plan.income.concept,
    p_offset_concept: plan.offset.concept,
    p_group: plan.group,
  };
}

/** Parámetros de la RPC `link_debt_jar` (migración 0012) a partir de `domain/planJarLink`. */
export function jarLinkArgs(debt: Pick<Debt, 'id'>, jar: Pick<Recurring, 'id'>, plan: JarLinkPlan) {
  return {
    p_debt: debt.id,
    p_recurring: jar.id,
    p_deleted: plan.deletedPaymentIds,
    p_created: plan.created.map(({ id, ym, amount, status, concept }) => ({
      id,
      ym,
      amount,
      status,
      concept,
    })),
    p_links: plan.links,
  };
}

/** numeric de Postgres (string o number) → number redondeado. Lo que no es número cuenta como 0. */
export function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? r2(n) : 0;
}

const str = (value: unknown): string => (value == null ? '' : String(value));
const strOrNull = (value: unknown): string | null => (value == null ? null : String(value));
const intOrNull = (value: unknown): number | null => (value == null ? null : Number(value));
const status = (value: unknown): MovementStatus => str(value) as MovementStatus;

export const toSettings = (r: Row): Settings => ({
  base_income: num(r.base_income),
  savings_default: num(r.savings_default),
  bank_checkpoint_id: strOrNull(r.bank_checkpoint_id),
});

export const toCategory = (r: Row): Category => ({
  id: str(r.id),
  name: str(r.name),
  grp: str(r.grp) as Group,
  budget: num(r.budget),
  pool: strOrNull(r.pool),
  external: Boolean(r.external),
  sort: Number(r.sort) || 0,
  active: Boolean(r.active),
  month_id: strOrNull(r.month_id),
});

export const toRecurring = (r: Row): Recurring => ({
  id: str(r.id),
  category_id: str(r.category_id),
  concept: str(r.concept),
  amount: num(r.amount),
  installments: intOrNull(r.installments),
  start_ym: intOrNull(r.start_ym),
  initial_status: status(r.initial_status ?? 'previsto'),
  jar_group: strOrNull(r.jar_group),
  deferred: Boolean(r.deferred),
  initial_balance: num(r.initial_balance),
  active: Boolean(r.active),
  sort: Number(r.sort) || 0,
});

export const toMonth = (r: Row): Month => ({
  id: str(r.id),
  ym: Number(r.ym),
  base_income: num(r.base_income),
  savings: num(r.savings),
  carry_over: num(r.carry_over),
  closed: Boolean(r.closed),
  first_movement_id: strOrNull(r.first_movement_id),
  // jsonb: sus importes ya llegan como number.
  snapshot: (r.snapshot as MonthSnapshot | null | undefined) ?? null,
});

export const toBudget = (r: Row): MonthBudget => ({
  month_id: str(r.month_id),
  category_id: str(r.category_id),
  original: num(r.original),
  prevision: num(r.prevision),
});

export const toDebt = (r: Row): Debt => ({
  id: str(r.id),
  name: str(r.name),
  direction: str(r.direction) as DebtDirection,
  total: num(r.total),
  category_id: strOrNull(r.category_id),
  // Antes de la migración 0012 no existe: sin hucha.
  recurring_id: strOrNull(r.recurring_id),
  note: str(r.note),
  closed: Boolean(r.closed),
  sort: Number(r.sort) || 0,
});

export const toDebtPayment = (r: Row): DebtPayment => ({
  id: str(r.id),
  debt_id: str(r.debt_id),
  ym: Number(r.ym),
  amount: num(r.amount),
  status: str(r.status) as DebtPaymentStatus,
  concept: str(r.concept),
  // Antes de la migración 0019 no existe; solo lo llevan las devoluciones (spec 07 §8.8).
  ...(r.repays_payment_id == null ? {} : { repays_payment_id: String(r.repays_payment_id) }),
});

export const toMovement = (r: Row): Movement => ({
  id: str(r.id),
  month_id: str(r.month_id),
  category_id: str(r.category_id),
  date: str(r.date),
  amount: num(r.amount),
  concept: str(r.concept),
  status: status(r.status),
  recurring_id: strOrNull(r.recurring_id),
  debt_payment_id: strOrNull(r.debt_payment_id),
  // Antes de la migración 0008 no existe: 0 conserva el orden por fecha.
  sort: r.sort == null ? 0 : num(r.sort),
  // Antes de la migración 0009 no existe: pago suelto.
  pay_group: strOrNull(r.pay_group),
  // Antes de la migración 0010 no existe: no es una compensación.
  covers_movement_id: strOrNull(r.covers_movement_id),
  // Antes de la migración 0014 no existe: sin aportación extra.
  extra_jar_id: strOrNull(r.extra_jar_id),
  // Antes de la migración 0019 no existe: no es el ajuste de una devolución.
  offsets_movement_id: strOrNull(r.offsets_movement_id),
  created_at: str(r.created_at),
  // Antes de la migración 0017 no existe: el cobrado, desde que se creó.
  cleared_at:
    r.cleared_at !== undefined
      ? strOrNull(r.cleared_at)
      : status(r.status) === 'cobrado'
        ? str(r.created_at)
        : null,
});
