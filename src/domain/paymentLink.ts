// Enlazar un pago ya hecho (spec 07 §11): un movimiento cobrado o interno del Mes paga un abono
// pendiente de Atrasos, o es una aportación extra a una hucha. Lógica pura.
import type { Debt, DebtPayment } from './atrasos';
import { debtMovementAmount } from './atrasos';
import { eur, r2 } from './money';
import { ymLabel } from './month';
import type { MovementKind } from './movementForm';
import { isJarMovement } from './movementMarks';
import type { RecurringById } from './movementMarks';
import type { Movement, MovementStatus, Recurring } from './types';

/** Lo que paga el movimiento: un abono (con `debt_payment_id`) o una hucha (con `extra_jar_id`). */
export type PaymentLink = { kind: 'abono'; paymentId: string } | { kind: 'hucha'; jarId: string };

/** Valor del desplegable "Qué paga": `abono:<id>` o `hucha:<id>`. */
export const linkValue = (link: PaymentLink): string =>
  link.kind === 'abono' ? `abono:${link.paymentId}` : `hucha:${link.jarId}`;

export function parseLinkValue(value: string): PaymentLink | null {
  const i = value.indexOf(':');
  const kind = value.slice(0, i);
  const id = value.slice(i + 1);
  if (i < 0 || !id) return null;
  if (kind === 'abono') return { kind, paymentId: id };
  if (kind === 'hucha') return { kind, jarId: id };
  return null;
}

export const sameLink = (a: PaymentLink | null, b: PaymentLink | null): boolean =>
  a === null || b === null ? a === b : linkValue(a) === linkValue(b);

type LinkableMovement = Pick<
  Movement,
  'status' | 'recurring_id' | 'debt_payment_id' | 'covers_movement_id' | 'extra_jar_id'
>;

/**
 * Enlace guardado de un movimiento (§11.3): su aportación extra o su abono. Una cuota de hucha,
 * una compensación o un previsto "(abono)" también tienen abono, pero no por este camino.
 */
export function savedLinkOf(m: LinkableMovement, recurring: RecurringById): PaymentLink | null {
  if (m.extra_jar_id) return { kind: 'hucha', jarId: m.extra_jar_id };
  if (
    m.debt_payment_id &&
    m.status !== 'previsto' &&
    m.covers_movement_id === null &&
    !isJarMovement(m, recurring)
  ) {
    return { kind: 'abono', paymentId: m.debt_payment_id };
  }
  return null;
}

/**
 * Si el bloque puede salir para un movimiento (`undefined` = nuevo), sin mirar estado ni signo: no
 * es una cuota de hucha, ni una compensación, ni un gasto pagado por otra persona (`hasCover`), ni
 * un previsto que ya tiene su abono.
 */
export function canLinkPayment(
  m: LinkableMovement | undefined,
  recurring: RecurringById,
  hasCover: boolean,
): boolean {
  if (!m) return !hasCover;
  if (hasCover || m.covers_movement_id !== null || isJarMovement(m, recurring)) return false;
  return m.debt_payment_id === null || savedLinkOf(m, recurring) !== null;
}

export interface LinkOption {
  value: string;
  label: string;
}

export interface LinkDebtGroup {
  debt: Debt;
  options: LinkOption[];
}

export interface LinkOptions {
  /** Abonos que se pueden pagar, agrupados por deuda (en el orden de `debts`). */
  debts: LinkDebtGroup[];
  /** Huchas para una aportación extra (solo gastos). */
  jars: LinkOption[];
}

export const hasLinkOptions = (o: LinkOptions): boolean => o.debts.length > 0 || o.jars.length > 0;

/** "noviembre 2026 · 50,00 € · atrasado". `ym`: el mes natural actual. */
export function linkPaymentLabel(p: Pick<DebtPayment, 'ym' | 'amount' | 'status'>, ym: number) {
  const state = p.status !== 'pendiente' ? ` · ${p.status}` : p.ym < ym ? ' · atrasado' : '';
  return `${ymLabel(p.ym)} · ${eur(p.amount)}${state}`;
}

/** Un gasto paga lo que debo; un ingreso, lo que me deben. */
const directionFor = (kind: MovementKind) => (kind === 'gasto' ? 'debo' : 'me_deben');

/**
 * Opciones de "Qué paga" (§11.1): abonos pendientes sin movimiento de las deudas abiertas del
 * sentido que toca y, para un gasto, las huchas activas no aplazadas. `linkedPaymentIds`: abonos
 * que ya tienen movimiento en algún mes. `keep`: el enlace guardado, que sale siempre (para verlo).
 */
export function linkOptions(
  kind: MovementKind,
  debts: readonly Debt[],
  payments: readonly DebtPayment[],
  linkedPaymentIds: Iterable<string>,
  recurring: readonly Recurring[],
  ym: number,
  keep: PaymentLink | null = null,
): LinkOptions {
  const linked = new Set(linkedPaymentIds);
  const keepPayment = keep?.kind === 'abono' ? keep.paymentId : null;
  const keepJar = keep?.kind === 'hucha' ? keep.jarId : null;
  const direction = directionFor(kind);
  const groups: LinkDebtGroup[] = [];
  for (const debt of debts) {
    const usable = !debt.closed && debt.direction === direction;
    const options = payments
      .filter(
        (p) =>
          p.debt_id === debt.id &&
          (p.id === keepPayment || (usable && p.status === 'pendiente' && !linked.has(p.id))),
      )
      .sort((a, b) => a.ym - b.ym)
      .map((p) => ({
        value: linkValue({ kind: 'abono', paymentId: p.id }),
        label: linkPaymentLabel(p, ym),
      }));
    if (options.length > 0) groups.push({ debt, options });
  }
  const jars = recurring
    .filter(
      (r) =>
        r.id === keepJar || (kind === 'gasto' && r.active && r.installments != null && !r.deferred),
    )
    .map((r) => ({
      value: linkValue({ kind: 'hucha', jarId: r.id }),
      label: r.active ? r.concept : `${r.concept} (inactiva)`,
    }));
  return { debts: groups, jars };
}

export interface LinkFormValues {
  on: boolean;
  /** Valor del desplegable (`linkValue`), o '' sin elegir. */
  value: string;
}

export type LinkFormResult = { ok: true; value: PaymentLink | null } | { ok: false; error: string };

export const SIGN_ERROR =
  'Un gasto solo puede pagar lo que debes o una hucha; un ingreso, lo que te deben.';

/**
 * Valida el bloque (§11.3). `saved`: el enlace que tenía al abrir el formulario; si no cambia, no
 * se exige que esté cobrado (como hasta ahora con los enlaces de un abono).
 */
export function parseLinkForm(
  v: LinkFormValues,
  kind: MovementKind,
  status: MovementStatus,
  saved: PaymentLink | null,
  debts: readonly Pick<Debt, 'id' | 'direction'>[],
  payments: readonly Pick<DebtPayment, 'id' | 'debt_id'>[],
): LinkFormResult {
  if (!v.on) return { ok: true, value: null };
  const link = parseLinkValue(v.value);
  if (!link) return { ok: false, error: 'Elige qué paga.' };
  if (link.kind === 'hucha') {
    if (kind !== 'gasto') return { ok: false, error: SIGN_ERROR };
  } else {
    const payment = payments.find((p) => p.id === link.paymentId);
    const debt = payment && debts.find((d) => d.id === payment.debt_id);
    if (!debt) return { ok: false, error: 'Elige qué paga.' };
    if (debt.direction !== directionFor(kind)) return { ok: false, error: SIGN_ERROR };
  }
  if (status === 'previsto' && !sameLink(link, saved)) {
    return { ok: false, error: 'Solo se puede enlazar un pago cobrado o interno.' };
  }
  return { ok: true, value: link };
}

/**
 * Lo que va a pasar al guardar (§11.2), o null si no hay nada que decir. `amount`: el importe del
 * movimiento con su signo.
 */
export function linkPreview(
  link: PaymentLink | null,
  amount: number,
  debts: readonly Pick<Debt, 'id' | 'direction'>[],
  payments: readonly DebtPayment[],
): string | null {
  if (!link) return null;
  if (link.kind === 'hucha') return 'Aportación extra: la cuota de la hucha no cambia.';
  const payment = payments.find((p) => p.id === link.paymentId);
  const debt = payment && debts.find((d) => d.id === payment.debt_id);
  if (!payment || !debt || payment.status !== 'pendiente' || !Number.isFinite(amount)) return null;
  const paid = debtMovementAmount(debt.direction, amount);
  const planned = r2(payment.amount);
  if (paid <= 0) return null;
  if (paid === planned) return `El abono pasará a pagado (${eur(paid)}).`;
  if (paid < planned) return `Faltan ${eur(r2(planned - paid))}: después podrás replanificarlos.`;
  return `Sobran ${eur(r2(paid - planned))}: se descuentan de los abonos siguientes.`;
}

/**
 * Campos del movimiento para guardar el enlace: el nuevo se pone y el que se suelta se quita. Lo
 * que no cambia va sin indicar (el Repo lo conserva).
 */
export function linkMovementFields(
  next: PaymentLink | null,
  saved: PaymentLink | null,
): { debt_payment_id?: string | null; extra_jar_id?: string | null } {
  const out: { debt_payment_id?: string | null; extra_jar_id?: string | null } = {};
  if (next?.kind === 'abono') out.debt_payment_id = next.paymentId;
  else if (saved?.kind === 'abono') out.debt_payment_id = null;
  if (next?.kind === 'hucha') out.extra_jar_id = next.jarId;
  else if (saved?.kind === 'hucha') out.extra_jar_id = null;
  return out;
}

/** Abono que se suelta al guardar (vuelve a pendiente), o null. */
export const releasedPaymentId = (
  next: PaymentLink | null,
  saved: PaymentLink | null,
): string | null => (saved?.kind === 'abono' && !sameLink(next, saved) ? saved.paymentId : null);
