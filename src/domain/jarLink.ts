// Deuda pagada con una hucha (spec 07 §9). Lógica pura: validar, planificar el enlace, qué
// movimientos pierden el enlace al quitarlo y qué abonos cambian al abrir un mes.
import type { Debt, DebtPayment } from './atrasos';
import { debtSummary } from './atrasos';
import { r2, sumBy } from './money';
import { ymAdd } from './month';
import type { Month, Movement, MovementStatus, NewMovement, Recurring } from './types';

/** Lo que se mira de la hucha. */
export type JarRecurring = Pick<
  Recurring,
  'id' | 'concept' | 'amount' | 'installments' | 'active' | 'deferred'
>;

/** Lo que se mira de los movimientos de la hucha. */
export type JarMovement = Pick<
  Movement,
  | 'id'
  | 'month_id'
  | 'amount'
  | 'status'
  | 'recurring_id'
  | 'debt_payment_id'
  | 'covers_movement_id'
>;

/** Una hucha activa, con cuotas y no aplazada. */
export const isJar = (r: JarRecurring): boolean =>
  r.active && r.installments != null && r.installments > 0 && !r.deferred && r2(r.amount) > 0;

/**
 * Por qué no se puede pagar `debt` con `jar` (spec 07 §9.5), o `null` si se puede. Una hucha paga
 * como mucho una deuda; volver a enlazar la misma deuda con la misma hucha sí se permite.
 */
export function jarLinkError(
  debt: Pick<Debt, 'id' | 'direction'>,
  jar: JarRecurring | undefined,
  debts: readonly Pick<Debt, 'id' | 'name' | 'recurring_id'>[],
): string | null {
  if (debt.direction !== 'debo') return 'Solo se puede pagar con una hucha lo que debes.';
  if (!jar || !isJar(jar)) return 'Elige una hucha activa con cuotas.';
  const other = debts.find((d) => d.id !== debt.id && d.recurring_id === jar.id);
  if (other) return `Esa hucha ya paga la deuda «${other.name.trim()}».`;
  return null;
}

/** Huchas que se pueden elegir para `debtId`: activas, con cuotas, no aplazadas y libres. */
export function jarOptions<R extends JarRecurring>(
  recurring: readonly R[],
  debts: readonly Pick<Debt, 'id' | 'recurring_id'>[],
  debtId: string | null,
): R[] {
  const taken = new Set(
    debts.filter((d) => d.id !== debtId && d.recurring_id).map((d) => d.recurring_id),
  );
  return recurring.filter((r) => isJar(r) && !taken.has(r.id));
}

/** La deuda que paga una hucha, si la hay. */
export const debtOfJar = <D extends Pick<Debt, 'recurring_id'>>(
  debts: readonly D[],
  recurringId: string,
): D | undefined => debts.find((d) => d.recurring_id === recurringId);

// ---------- Enlazar ----------

export interface JarLinkInput {
  debt: Pick<Debt, 'id' | 'total'>;
  /** Todos los abonos (se usan los de la deuda). */
  payments: readonly DebtPayment[];
  jar: Pick<Recurring, 'id' | 'amount'>;
  /** Movimientos (basta con los de la hucha; el resto se ignora). */
  movements: readonly JarMovement[];
  /** Meses que existen, para saber el `ym` de cada movimiento. */
  months: readonly Pick<Month, 'id' | 'ym'>[];
  /** "Primera cuota que cuenta". */
  firstYm: number;
  /** Ids de los abonos nuevos (se generan en el cliente). */
  newId(): string;
}

export interface JarLink {
  movement_id: string;
  payment_id: string;
}

export interface JarLinkPlan {
  /** Abonos `pendiente` que se sustituyen. */
  deletedPaymentIds: string[];
  /** Sus previstos "(abono)" en el Mes, que se borran con ellos. */
  deletedMovementIds: string[];
  /** Abonos nuevos, uno por mes desde `firstYm`. */
  created: DebtPayment[];
  /** Cuotas de meses que ya existen que quedan enlazadas a su abono. */
  links: JarLink[];
  /** resto − planificado después de enlazar: > 0 faltan, < 0 sobran (aviso de §3). */
  unplanned: number;
}

/** Más meses que esto sería un error (una cuota de céntimos): se corta. */
const MAX_PAYMENTS = 600;

/**
 * Enlazar una deuda `debo` con una hucha (spec 07 §9.1). Los abonos pendientes se sustituyen por
 * uno por mes con el importe de la cuota hasta llegar o pasar del resto. En los meses que ya
 * existen, la cuota de la hucha se enlaza a su abono: si está cobrada o interna, el abono nace
 * pagado; si está prevista, pendiente; en los dos casos con el importe de esa cuota. Un mes cuya
 * cuota ya paga otro abono que se queda (p. ej. tras quitar y volver a poner la hucha) se salta.
 */
export function planJarLink({
  debt,
  payments,
  jar,
  movements,
  months,
  firstYm,
  newId,
}: JarLinkInput): JarLinkPlan {
  const own = payments.filter((p) => p.debt_id === debt.id);
  const deleted = own.filter((p) => p.status === 'pendiente');
  const deletedIds = new Set(deleted.map((p) => p.id));
  const kept = own.filter((p) => !deletedIds.has(p.id));
  const keptIds = new Set(kept.map((p) => p.id));
  const remaining = debtSummary(debt, kept, firstYm).remaining;

  const ymById = new Map(months.map((m) => [m.id, m.ym]));
  /** Cuota de la hucha por mes; `null` si ya paga un abono que se queda. */
  const quotaByYm = new Map<number, JarMovement | null>();
  for (const m of movements) {
    if (m.recurring_id !== jar.id || m.covers_movement_id !== null) continue;
    const ym = ymById.get(m.month_id);
    if (ym === undefined || ym < firstYm || quotaByYm.get(ym) === null) continue;
    if (m.debt_payment_id && keptIds.has(m.debt_payment_id)) quotaByYm.set(ym, null);
    else if (!quotaByYm.has(ym)) quotaByYm.set(ym, m);
  }

  const created: DebtPayment[] = [];
  const links: JarLink[] = [];
  const quota = r2(jar.amount);
  let sum = 0;
  for (let i = 0; sum < remaining && quota > 0 && i < MAX_PAYMENTS; i++) {
    const ym = ymAdd(firstYm, i);
    const movement = quotaByYm.get(ym);
    if (movement === null) continue;
    const amount = movement ? r2(Math.abs(movement.amount)) : quota;
    const status = movement && movement.status !== 'previsto' ? 'pagado' : 'pendiente';
    const payment: DebtPayment = {
      id: newId(),
      debt_id: debt.id,
      ym,
      amount,
      status,
      concept: '',
    };
    created.push(payment);
    if (movement) links.push({ movement_id: movement.id, payment_id: payment.id });
    sum = r2(sum + amount);
  }

  return {
    deletedPaymentIds: deleted.map((p) => p.id),
    deletedMovementIds: movements
      .filter(
        (m) =>
          m.debt_payment_id !== null &&
          deletedIds.has(m.debt_payment_id) &&
          m.status === 'previsto' &&
          m.recurring_id === null &&
          m.covers_movement_id === null,
      )
      .map((m) => m.id),
    created,
    links,
    unplanned: debtSummary(debt, [...kept, ...created], firstYm).unplanned,
  };
}

// ---------- Dejar de pagar con la hucha ----------

/** Cuotas previstas de la hucha enlazadas a abonos de la deuda: pierden el enlace (§9.4). */
export function jarUnlinkMovementIds(
  debt: Pick<Debt, 'id' | 'recurring_id'>,
  payments: readonly Pick<DebtPayment, 'id' | 'debt_id'>[],
  movements: readonly JarMovement[],
): string[] {
  if (!debt.recurring_id) return [];
  const own = new Set(payments.filter((p) => p.debt_id === debt.id).map((p) => p.id));
  return movements
    .filter(
      (m) =>
        m.status === 'previsto' &&
        m.recurring_id === debt.recurring_id &&
        m.debt_payment_id !== null &&
        own.has(m.debt_payment_id),
    )
    .map((m) => m.id);
}

// ---------- Al abrir un mes ----------

export interface OpenMonthPaymentUpdate {
  id: string;
  amount: number;
  status: 'pendiente' | 'pagado';
}

/**
 * Abonos que cambian al abrir un mes (§9.2): los enlazados a una cuota de hucha toman su importe
 * y pasan a pagado si la cuota nace cobrada o interna. Solo se aplica a abonos pendientes.
 */
export function openMonthPaymentUpdates(
  movements: readonly Pick<NewMovement, 'amount' | 'status' | 'recurring_id' | 'debt_payment_id'>[],
): OpenMonthPaymentUpdate[] {
  return movements.flatMap((m) =>
    m.recurring_id && m.debt_payment_id
      ? [
          {
            id: m.debt_payment_id,
            amount: r2(Math.abs(m.amount)),
            status: paidOnOpen(m.status) ? ('pagado' as const) : ('pendiente' as const),
          },
        ]
      : [],
  );
}

const paidOnOpen = (s: MovementStatus) => s === 'cobrado' || s === 'interno';

/** Cuotas del plan de un mes que pagan una deuda: 🔗 con su nombre en la vista previa. */
export function jarLinksInPlan(
  movements: readonly Pick<
    NewMovement,
    'concept' | 'amount' | 'recurring_id' | 'debt_payment_id'
  >[],
  debts: readonly Pick<Debt, 'id' | 'name'>[],
  payments: readonly Pick<DebtPayment, 'id' | 'debt_id'>[],
): { concept: string; amount: number; debtName: string }[] {
  const debtById = new Map(debts.map((d) => [d.id, d]));
  const debtOfPayment = new Map(payments.map((p) => [p.id, debtById.get(p.debt_id)]));
  return movements.flatMap((m) => {
    const debt = m.recurring_id && m.debt_payment_id && debtOfPayment.get(m.debt_payment_id);
    return debt ? [{ concept: m.concept, amount: m.amount, debtName: debt.name }] : [];
  });
}

/** Resumen corto del plan para el formulario: "10 abonos de 202701 a 202710". */
export function jarPlanTotals(plan: Pick<JarLinkPlan, 'created'>): {
  count: number;
  total: number;
  from: number | null;
  to: number | null;
} {
  const yms = plan.created.map((p) => p.ym);
  return {
    count: plan.created.length,
    total: sumBy(plan.created, (p) => p.amount),
    from: yms.length ? Math.min(...yms) : null,
    to: yms.length ? Math.max(...yms) : null,
  };
}
