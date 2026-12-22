// Pantalla Atrasos (spec 07 §6): estados, agrupación, "Añadir al mes" y formularios. Lógica pura.
import type { Debt, DebtDirection, DebtPayment, DebtSummary, NewDebtPayment } from './atrasos';
import { debtMovementAmount, debtPaymentConcept, debtSummary, planPayments } from './atrasos';
import { amountText, parseAmount, r2 } from './money';
import { ymAdd, ymFirstDay } from './month';
import { monthInputToYm, ymToMonthInput } from './settingsForms';
import type { Month, Movement } from './types';

type Errors<K extends string> = Partial<Record<K, string>>;
type Result<T, K extends string> = { ok: true; value: T } | { ok: false; errors: Errors<K> };
const done = <T, K extends string>(value: T, errors: Errors<K>): Result<T, K> =>
  Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value };

// ---------- Estado de un abono ----------

/** Chip del abono: pendiente naranja, atrasado rojo, pagado verde, perdonado gris. */
export type PaymentView = 'pendiente' | 'atrasado' | 'pagado' | 'perdonado';

export const paymentView = (p: Pick<DebtPayment, 'status' | 'ym'>, ym: number): PaymentView =>
  p.status === 'pendiente' && p.ym < ym ? 'atrasado' : p.status;

/** Qué hace "Pagado" con `paid`: marcarlo, descontar el exceso de los siguientes o replanificar. */
export function paidAction(planned: number, paid: number): 'paid' | 'overpaid' | 'short' {
  const a = r2(paid);
  const b = r2(planned);
  return a === b ? 'paid' : a > b ? 'overpaid' : 'short';
}

/** Importe real pagado: ≥ 0 (0 = no pagó nada). */
export function parsePaidAmount(
  text: string,
): { ok: true; value: number } | { ok: false; error: string } {
  const n = parseAmount(text);
  if (!Number.isFinite(n)) return { ok: false, error: 'Escribe un importe.' };
  if (n < 0) return { ok: false, error: 'No puede ser negativo.' };
  return { ok: true, value: r2(n) };
}

// ---------- "Añadir al mes" ----------

export interface Addable {
  payment: DebtPayment;
  month: Month;
}

/**
 * Abonos pendientes de la deuda que caen en un mes abierto (no cerrado) y aún no tienen
 * movimiento. Sin categoría o con la deuda cerrada no entran en el Mes.
 */
export function addableToMonth(
  debt: Pick<Debt, 'id' | 'category_id' | 'closed'>,
  payments: readonly DebtPayment[],
  months: readonly Month[],
  linkedPaymentIds: Iterable<string>,
): Addable[] {
  if (!debt.category_id || debt.closed) return [];
  const linked = new Set(linkedPaymentIds);
  const byYm = new Map(months.filter((m) => !m.closed).map((m) => [m.ym, m]));
  const out: Addable[] = [];
  for (const payment of payments) {
    if (payment.debt_id !== debt.id || payment.status !== 'pendiente') continue;
    if (linked.has(payment.id)) continue;
    const month = byYm.get(payment.ym);
    if (month) out.push({ payment, month });
  }
  return out;
}

/** El previsto de un abono, igual que al abrir el mes (`planNewMonth`). */
export function debtPaymentMovement(
  debt: Pick<Debt, 'name' | 'direction' | 'category_id'>,
  payment: DebtPayment,
  month: Pick<Month, 'id' | 'ym'>,
): Omit<
  Movement,
  | 'id'
  | 'created_at'
  | 'cleared_at'
  | 'sort'
  | 'pay_group'
  | 'covers_movement_id'
  | 'extra_jar_id'
  | 'offsets_movement_id'
> {
  if (!debt.category_id) throw new Error(`«${debt.name}» no tiene categoría para el Mes.`);
  return {
    month_id: month.id,
    category_id: debt.category_id,
    date: ymFirstDay(month.ym),
    amount: debtMovementAmount(debt.direction, payment.amount),
    concept: debtPaymentConcept(debt, payment),
    status: 'previsto',
    recurring_id: null,
    debt_payment_id: payment.id,
  };
}

// ---------- Lista de deudas ----------

export interface DebtRow {
  debt: Debt;
  summary: DebtSummary;
  paymentCount: number;
}

export interface DebtGroups {
  owedToMe: DebtRow[];
  iOwe: DebtRow[];
  /** Cerradas: van al desplegable "Saldadas". */
  settled: DebtRow[];
}

/** Respeta el orden de `debts` dentro de cada grupo; ordena por `sort` y nombre. */
export function groupDebts(
  debts: readonly Debt[],
  payments: readonly DebtPayment[],
  ym: number,
): DebtGroups {
  const rows = [...debts]
    .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, 'es'))
    .map((debt) => ({
      debt,
      summary: debtSummary(debt, payments, ym),
      paymentCount: payments.filter((p) => p.debt_id === debt.id).length,
    }));
  const open = rows.filter((r) => !r.debt.closed);
  return {
    owedToMe: open.filter((r) => r.debt.direction === 'me_deben'),
    iOwe: open.filter((r) => r.debt.direction === 'debo'),
    settled: rows.filter((r) => r.debt.closed),
  };
}

// ---------- Planificar cuotas ----------

/** Mes de inicio propuesto: el siguiente al último abono, y nunca antes del mes actual. */
export function defaultPlanStart(
  payments: readonly DebtPayment[],
  debtId: string,
  ym: number,
): number {
  const own = payments.filter((p) => p.debt_id === debtId).map((p) => p.ym);
  if (own.length === 0) return ym;
  return Math.max(ym, ymAdd(Math.max(...own), 1));
}

export interface PlanFormValues {
  installment: string;
  /** `<input type="month">`: "2026-12". */
  start_ym: string;
}

type PlanFields = keyof PlanFormValues;
type PlannedPayment = Omit<NewDebtPayment, 'debt_id'>;

/** Abonos pendientes para `amount` (lo que queda por planificar). */
export function parsePlanForm(
  v: PlanFormValues,
  amount: number,
): Result<PlannedPayment[], PlanFields> {
  const errors: Errors<PlanFields> = {};
  const installment = parseAmount(v.installment);
  if (!(r2(amount) > 0)) errors.installment = 'No queda nada por planificar.';
  else if (!Number.isFinite(installment) || !(r2(installment) > 0)) {
    errors.installment = 'La cuota tiene que ser mayor que 0.';
  }
  const start = monthInputToYm(v.start_ym);
  if (start === null) errors.start_ym = 'Elige el mes de inicio.';
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: planPayments(r2(amount), r2(installment), start as number) };
}

// ---------- Nueva deuda / editar ----------

// ---------- Pagar con una hucha (spec 07 §9.1) ----------

export interface JarLinkFormValues {
  /** '' = sin elegir. */
  recurring_id: string;
  /** "Primera cuota que cuenta", `<input type="month">`. */
  first_ym: string;
}

export interface JarChoice {
  recurringId: string;
  firstYm: number;
}

export function parseJarLinkForm(v: JarLinkFormValues): Result<JarChoice, keyof JarLinkFormValues> {
  const errors: Errors<keyof JarLinkFormValues> = {};
  if (!v.recurring_id) errors.recurring_id = 'Elige una hucha activa con cuotas.';
  const firstYm = monthInputToYm(v.first_ym);
  if (firstYm === null) errors.first_ym = 'Elige el mes.';
  return done({ recurringId: v.recurring_id, firstYm: firstYm ?? 0 }, errors);
}

export interface DebtFormValues extends PlanFormValues, JarLinkFormValues {
  name: string;
  direction: DebtDirection;
  total: string;
  /** '' = sin categoría (sus abonos no entran en el Mes). */
  category_id: string;
  note: string;
  /** "Planificar cuotas" en el mismo formulario (solo al crear). */
  plan: boolean;
  /** "Pagar con una hucha" en vez de planificar (solo al crear y con "Debo"). */
  jar: boolean;
}

export type DebtFields = Pick<Debt, 'name' | 'direction' | 'total' | 'category_id' | 'note'>;

export const emptyDebtForm = (ym: number): DebtFormValues => ({
  name: '',
  direction: 'me_deben',
  total: '',
  category_id: '',
  note: '',
  plan: false,
  installment: '',
  start_ym: ymToMonthInput(ym),
  jar: false,
  recurring_id: '',
  first_ym: ymToMonthInput(ym),
});

export const debtToForm = (d: Debt, ym: number): DebtFormValues => ({
  ...emptyDebtForm(ym),
  name: d.name,
  direction: d.direction,
  total: amountText(d.total),
  category_id: d.category_id ?? '',
  note: d.note,
});

/** `selfId`: la deuda que se edita (no cuenta como repetida y no se planifica). */
export function parseDebtForm(
  v: DebtFormValues,
  debts: readonly Pick<Debt, 'id' | 'name'>[],
  selfId?: string,
): Result<
  { debt: DebtFields; plan: PlannedPayment[]; jar: JarChoice | null },
  keyof DebtFormValues
> {
  const errors: Errors<keyof DebtFormValues> = {};
  const name = v.name.trim();
  const key = name.toLocaleLowerCase('es');
  if (!name) errors.name = 'Escribe un nombre.';
  else if (debts.some((d) => d.id !== selfId && d.name.trim().toLocaleLowerCase('es') === key)) {
    errors.name = 'Ya hay una deuda con ese nombre.';
  }
  const total = r2(parseAmount(v.total));
  // Al editar vale 0: las deudas creadas desde "Lo pagué por otra persona" nacen así (spec 07 §8).
  if (selfId === undefined) {
    if (!Number.isFinite(total) || !(total > 0))
      errors.total = 'El total tiene que ser mayor que 0.';
  } else if (!Number.isFinite(total) || total < 0) {
    errors.total = 'El total no puede ser negativo.';
  }

  // Pagar con una hucha sustituye a planificar y deja la deuda sin categoría (spec 07 §9.1).
  let jar: JarChoice | null = null;
  const withJar = v.jar && !selfId && v.direction === 'debo';
  if (withJar) {
    const r = parseJarLinkForm(v);
    if (r.ok) jar = r.value;
    else Object.assign(errors, r.errors);
  }

  let plan: PlannedPayment[] = [];
  if (v.plan && !withJar && !selfId && !errors.total) {
    const r = parsePlanForm(v, total);
    if (r.ok) plan = r.value;
    else Object.assign(errors, r.errors);
  }
  return done(
    {
      debt: {
        name,
        direction: v.direction,
        total,
        category_id: withJar ? null : v.category_id || null,
        note: v.note.trim(),
      },
      plan,
      jar,
    },
    errors,
  );
}

// ---------- Abono: "+ Abono" y "Editar" ----------

export interface PaymentFormValues {
  ym: string;
  amount: string;
  concept: string;
}

export const paymentToForm = (p: Pick<DebtPayment, 'ym' | 'amount' | 'concept'>) => ({
  ym: ymToMonthInput(p.ym),
  amount: amountText(p.amount),
  concept: p.concept,
});

export function parsePaymentForm(
  v: PaymentFormValues,
): Result<Pick<DebtPayment, 'ym' | 'amount' | 'concept'>, keyof PaymentFormValues> {
  const errors: Errors<keyof PaymentFormValues> = {};
  const ym = monthInputToYm(v.ym);
  if (ym === null) errors.ym = 'Elige el mes.';
  const n = parseAmount(v.amount);
  if (!Number.isFinite(n)) errors.amount = 'Escribe un importe.';
  else if (r2(n) === 0) errors.amount = 'El importe no puede ser 0.';
  return done({ ym: ym ?? 0, amount: r2(n), concept: v.concept.trim() }, errors);
}
