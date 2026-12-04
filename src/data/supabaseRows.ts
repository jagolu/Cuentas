// Filas tal como las devuelve Supabase → tipos del dominio.
// Los `numeric(12,2)` pueden llegar como string: se normalizan siempre con num() (spec 02).
import { r2 } from '../domain';
import type {
  Category,
  Group,
  Month,
  MonthBudget,
  MonthPlan,
  Movement,
  MovementStatus,
  Recurring,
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
});

export const toBudget = (r: Row): MonthBudget => ({
  month_id: str(r.month_id),
  category_id: str(r.category_id),
  original: num(r.original),
  prevision: num(r.prevision),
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
  created_at: str(r.created_at),
});
