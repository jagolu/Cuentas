// Atrasos: pagos aplazados, deudas, balance (la casilla F24 del Excel) y replanificación de abonos.
// Spec 07 §3. Lógica pura: `ym` es siempre el mes natural actual, no el mes que se está viendo.
import { installmentNumber } from './installments';
import { r2, sumBy } from './money';
import { ymAdd } from './month';
import type { Movement, Recurring } from './types';

export type DebtDirection = 'me_deben' | 'debo';
/** pendiente: planificado (atrasado si su mes ya pasó) · pagado · perdonado: cuenta como pagado sin mover dinero. */
export type DebtPaymentStatus = 'pendiente' | 'pagado' | 'perdonado';
export type ReplanMode = 'extra' | 'spread' | 'forgive';

export interface Debt {
  id: string;
  name: string;
  direction: DebtDirection;
  total: number;
  /** Categoría en la que entran sus abonos en el Mes. Sin categoría, no entran. */
  category_id: string | null;
  /**
   * Hucha que la va pagando (spec 07 §9, migración 0012): solo en deudas `debo`. Cada cuota de la
   * hucha es un abono. Mientras está enlazada no tiene `category_id`.
   */
  recurring_id: string | null;
  note: string;
  closed: boolean;
  sort: number;
}

export interface DebtPayment {
  id: string;
  debt_id: string;
  /** YYYYMM */
  ym: number;
  /** Negativo = aumenta la deuda (p. ej. un regalo). */
  amount: number;
  status: DebtPaymentStatus;
  concept: string;
  /**
   * Devolución R de la parte de otra persona (spec 07 §8.8, migración 0019): id del abono A
   * (−X) que devuelve. Sin indicar = null.
   */
  repays_payment_id?: string | null;
}

export type NewDebtPayment = Omit<DebtPayment, 'id'>;

// ---------- Pagos aplazados ----------

/** Lo que necesitan los cálculos de un recurrente aplazado. */
export type DeferredRecurring = Pick<
  Recurring,
  'id' | 'concept' | 'amount' | 'installments' | 'start_ym' | 'active'
> & { deferred?: boolean };

export interface DeferredRow {
  id: string;
  concept: string;
  amount: number;
  installments: number;
  /** Cuota aplicada (0 si aún no ha empezado). */
  k: number;
  total: number;
  remaining: number;
}

export interface DeferredSummary {
  /** Los de resto 0 van al final. */
  rows: DeferredRow[];
  remaining: number;
  /** "Al mes": Σ cuotas de los aplazados activos. */
  perMonth: number;
}

export function deferredSummary(recs: readonly DeferredRecurring[], ym: number): DeferredSummary {
  const rows: DeferredRow[] = [];
  for (const r of recs) {
    if (!r.deferred || !r.active || !r.installments || !r.start_ym) continue;
    const n = r.installments;
    const k = ym < r.start_ym ? 0 : (installmentNumber(ym, r.start_ym, n) ?? 0);
    rows.push({
      id: r.id,
      concept: r.concept,
      amount: r.amount,
      installments: n,
      k,
      total: r2(r.amount * n),
      remaining: r2(r.amount * (n - k)),
    });
  }
  const sorted = [
    ...rows.filter((x) => x.remaining !== 0),
    ...rows.filter((x) => x.remaining === 0),
  ];
  return {
    rows: sorted,
    remaining: sumBy(rows, (x) => x.remaining),
    perMonth: sumBy(rows, (x) => x.amount),
  };
}

// ---------- Deudas ----------

export interface DebtSummary {
  /** Σ abonos pagados o perdonados. */
  paid: number;
  /** total − pagado. */
  remaining: number;
  /** Σ abonos pendientes. */
  planned: number;
  /** remaining − planned: > 0 "Faltan X € por planificar", < 0 "Sobran X € planificados". */
  unplanned: number;
  /** Σ pendientes de meses anteriores a `ym`. */
  overdue: number;
}

const isSettled = (p: Pick<DebtPayment, 'status'>) => p.status !== 'pendiente';

export function debtSummary(
  debt: Pick<Debt, 'id' | 'total'>,
  payments: readonly DebtPayment[],
  ym: number,
): DebtSummary {
  const own = payments.filter((p) => p.debt_id === debt.id);
  const paid = sumBy(own.filter(isSettled), (p) => p.amount);
  const pending = own.filter((p) => !isSettled(p));
  const planned = sumBy(pending, (p) => p.amount);
  const remaining = r2(debt.total - paid);
  return {
    paid,
    remaining,
    planned,
    unplanned: r2(remaining - planned),
    overdue: sumBy(
      pending.filter((p) => p.ym < ym),
      (p) => p.amount,
    ),
  };
}

/**
 * Solo se puede borrar una deuda saldada: resto 0 y ningún abono pendiente (spec 07 §6). Borrarla
 * no toca los meses: sus movimientos se quedan como están, solo pierden el enlace.
 */
export function canDeleteDebt(
  debt: Pick<Debt, 'id' | 'total'>,
  payments: readonly DebtPayment[],
): boolean {
  const pending = payments.some((p) => p.debt_id === debt.id && !isSettled(p));
  return !pending && debtSummary(debt, payments, 0).remaining === 0;
}

// ---------- Balance (F24) ----------

export interface AtrasosBalance {
  deferred: number;
  owedToMe: number;
  iOwe: number;
  /** > 0 "a tu favor", < 0 "debes". */
  balance: number;
}

export function atrasosBalance(
  recs: readonly DeferredRecurring[],
  debts: readonly Pick<Debt, 'id' | 'total' | 'direction'>[],
  payments: readonly DebtPayment[],
  ym: number,
): AtrasosBalance {
  const deferred = deferredSummary(recs, ym).remaining;
  const rest = (dir: DebtDirection) =>
    sumBy(
      debts.filter((d) => d.direction === dir),
      (d) => debtSummary(d, payments, ym).remaining,
    );
  const owedToMe = rest('me_deben');
  const iOwe = rest('debo');
  return { deferred, owedToMe, iOwe, balance: r2(deferred + owedToMe - iOwe) };
}

// ---------- Planificar cuotas ----------

/** `ceil(importe / cuota)` abonos pendientes en meses consecutivos; el último recoge lo que falte. */
export function planPayments(
  amount: number,
  installment: number,
  startYm: number,
): Omit<NewDebtPayment, 'debt_id'>[] {
  if (!(amount > 0) || !(installment > 0)) return [];
  const out: Omit<NewDebtPayment, 'debt_id'>[] = [];
  let left = r2(amount);
  for (let i = 0; left > 0; i++) {
    const a = r2(Math.min(installment, left));
    out.push({ ym: ymAdd(startYm, i), amount: a, status: 'pendiente', concept: '' });
    left = r2(left - a);
  }
  return out;
}

// ---------- Relación con el Mes (§5) ----------

/** Importe del movimiento de un abono: ingreso (negativo) si me deben, gasto si debo. */
export const debtMovementAmount = (direction: DebtDirection, amount: number): number =>
  r2(direction === 'me_deben' ? -amount : amount) + 0;

/** Lo pagado según un movimiento: lo contrario de `debtMovementAmount`. */
const paidFromMovement = (direction: DebtDirection, movementAmount: number): number =>
  debtMovementAmount(direction, movementAmount);

/** Concepto del previsto: el del abono o "<nombre> (abono)". */
export const debtPaymentConcept = (
  debt: Pick<Debt, 'name'>,
  payment: Pick<DebtPayment, 'concept'>,
): string => payment.concept.trim() || `${debt.name} (abono)`;

export type DebtSync =
  | { kind: 'none' }
  /** Previsto con otro importe: el abono pendiente toma ese importe. */
  | { kind: 'amount'; paymentId: string; amount: number }
  /** Cobrado o interno por lo planificado: el abono pasa a pagado. */
  | { kind: 'paid'; paymentId: string; paid: number }
  /** Por más: pagado, y el exceso se descuenta de los pendientes posteriores (`replan`). */
  | { kind: 'overpaid'; paymentId: string; paid: number }
  /** Por menos: se ofrece replanificar; si no, pagado con `paid` sin replanificar. */
  | { kind: 'short'; paymentId: string; paid: number; planned: number };

/** Qué le pasa al abono enlazado al guardar un movimiento. Solo actúa sobre abonos pendientes. */
export function debtSyncFor(
  movement: Pick<Movement, 'amount' | 'status' | 'debt_payment_id'>,
  payment: DebtPayment | undefined,
  debt: Pick<Debt, 'direction'> | undefined,
): DebtSync {
  if (!movement.debt_payment_id || !payment || !debt) return { kind: 'none' };
  if (payment.id !== movement.debt_payment_id || payment.status !== 'pendiente') {
    return { kind: 'none' };
  }
  const value = paidFromMovement(debt.direction, movement.amount);
  const planned = r2(payment.amount);
  const paymentId = payment.id;
  if (movement.status === 'previsto') {
    return value === planned ? { kind: 'none' } : { kind: 'amount', paymentId, amount: value };
  }
  if (value === planned) return { kind: 'paid', paymentId, paid: value };
  if (value > planned) return { kind: 'overpaid', paymentId, paid: value };
  return { kind: 'short', paymentId, paid: value, planned };
}

// ---------- Replanificar ----------

export interface ReplanResult {
  /** Abonos existentes con sus nuevos valores (el replanificado incluido). */
  updated: DebtPayment[];
  created: NewDebtPayment[];
  deletedIds: string[];
}

/**
 * El abono `paymentId` pasa a pagado con `paidAmount` y la diferencia con lo planificado se recoloca
 * según `mode`. Si pagó de más, el exceso se descuenta de los pendientes posteriores desde el último.
 */
export function replan(
  payments: readonly DebtPayment[],
  paymentId: string,
  paidAmount: number,
  mode: ReplanMode,
): ReplanResult {
  const target = payments.find((p) => p.id === paymentId);
  if (!target) throw new Error(`Abono ${paymentId} no encontrado`);
  const paid = r2(paidAmount);
  const own = payments.filter((p) => p.debt_id === target.debt_id);
  const later = laterPending(payments, target);
  const result: ReplanResult = {
    updated: [{ ...target, status: 'pagado', amount: paid }],
    created: [],
    deletedIds: [],
  };
  const d = r2(target.amount - paid);
  if (d === 0) return result;

  if (d < 0) {
    let excess = -d;
    for (const p of [...later].reverse()) {
      if (excess <= 0) break;
      const take = r2(Math.min(excess, p.amount));
      if (take <= 0) continue;
      excess = r2(excess - take);
      const left = r2(p.amount - take);
      if (left === 0) result.deletedIds.push(p.id);
      else result.updated.push({ ...p, amount: left });
    }
    return result;
  }

  const extraMonth = (): NewDebtPayment => ({
    debt_id: target.debt_id,
    ym: ymAdd(Math.max(...own.map((p) => p.ym)), 1),
    amount: d,
    status: 'pendiente',
    concept: '',
  });

  if (mode === 'forgive') {
    result.created.push({
      debt_id: target.debt_id,
      ym: target.ym,
      amount: d,
      status: 'perdonado',
      concept: '',
    });
  } else if (mode === 'spread' && later.length > 0) {
    const share = r2(d / later.length);
    later.forEach((p, i) => {
      const add = i === later.length - 1 ? r2(d - share * (later.length - 1)) : share;
      result.updated.push({ ...p, amount: r2(p.amount + add) });
    });
  } else {
    result.created.push(extraMonth());
  }
  return result;
}

/** Pendientes posteriores (por mes) de la misma deuda: entre ellos se reparte en el modo `spread`. */
function laterPending(payments: readonly DebtPayment[], target: DebtPayment): DebtPayment[] {
  return payments
    .filter(
      (p) =>
        p.debt_id === target.debt_id &&
        p.id !== target.id &&
        p.status === 'pendiente' &&
        p.ym > target.ym,
    )
    .sort((a, b) => a.ym - b.ym);
}

/** "Repartir en los N meses restantes": cuántos pendientes posteriores hay. */
export function laterPendingCount(payments: readonly DebtPayment[], paymentId: string): number {
  const target = payments.find((p) => p.id === paymentId);
  return target ? laterPending(payments, target).length : 0;
}

/** Cómo quedan los abonos tras `replan` (vista previa del modal), ordenados por mes. */
export function applyReplan(
  payments: readonly DebtPayment[],
  result: ReplanResult,
): (DebtPayment | (NewDebtPayment & { id: null }))[] {
  const updated = new Map(result.updated.map((p) => [p.id, p]));
  const deleted = new Set(result.deletedIds);
  return [
    ...payments.filter((p) => !deleted.has(p.id)).map((p) => updated.get(p.id) ?? p),
    ...result.created.map((p) => ({ ...p, id: null })),
  ].sort((a, b) => a.ym - b.ym);
}
