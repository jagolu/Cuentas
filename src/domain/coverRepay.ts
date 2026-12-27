// «Me lo ha pagado» (spec 07 §8.8): la parte X de otra persona, que su compensación K ya contaba
// como devuelta, se convierte en el pago real. En el mismo mes que el gasto G, K pasa a cobrado;
// en un mes posterior se apuntan un ingreso I (cobrado) y un ajuste J (interno) que suman 0. En
// los dos casos, un abono R (+X, pagado) devuelve el abono A (−X) de la deuda.
import type { Debt, DebtPayment } from './atrasos';
import { coverShare } from './cover';
import { dayMonth } from './categoryView';
import { eur } from './money';
import { ymFromDate, ymLabel, ymOfDate } from './month';
import { PAY_GROUP_MAX } from './payGroups';
import type { Category, Month, Movement } from './types';

/** La compensación K tal como la necesita el plan. */
export type RepayCover = Pick<
  Movement,
  'id' | 'month_id' | 'category_id' | 'date' | 'amount' | 'status' | 'covers_movement_id'
>;

/** Devolución R de un abono A, si ya está pagada. */
export function repaymentOf<P extends Pick<DebtPayment, 'repays_payment_id'>>(
  payments: readonly P[],
  paymentId: string,
): P | undefined {
  return payments.find((p) => p.repays_payment_id === paymentId);
}

/** Si el abono A (la parte de una persona) ya está devuelto. */
export const isRepaid = (
  payments: readonly Pick<DebtPayment, 'repays_payment_id'>[],
  paymentId: string,
): boolean => repaymentOf(payments, paymentId) !== undefined;

const isoDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** Concepto del ingreso I en un mes posterior: "Carlos (devuelve su parte)". */
export const repayIncomeConcept = (debt: Pick<Debt, 'name'>): string =>
  `${debt.name.trim()} (devuelve su parte)`;

/** Concepto del ajuste J: "Ya contado en diciembre 2026". */
export const repayOffsetConcept = (expenseYm: number): string =>
  `Ya contado en ${ymLabel(expenseYm)}`;

const sameName = (a: string, b: string) =>
  a.trim().toLocaleLowerCase('es') === b.trim().toLocaleLowerCase('es');

/**
 * Grupo de I y J: "Cena · Carlos te lo pagó", recortado a `PAY_GROUP_MAX`, con " (2)", " (3)"…
 * si ya hay uno con ese nombre en la categoría (`taken`).
 */
export function repayGroupName(
  concept: string,
  debt: Pick<Debt, 'name'>,
  taken: readonly string[] = [],
): string {
  const base = `${concept.trim()} · ${debt.name.trim()} te lo pagó`;
  const fit = (suffix: string) => `${base.slice(0, PAY_GROUP_MAX - suffix.length).trim()}${suffix}`;
  for (let n = 1; ; n++) {
    const name = fit(n === 1 ? '' : ` (${n})`);
    if (!taken.some((t) => sameName(t, name))) return name;
  }
}

/** Categoría por defecto de I y J: la de G, salvo que sea una categoría solo de su mes. */
export function repayDefaultCategory(
  cover: Pick<Movement, 'category_id'>,
  categories: readonly Pick<Category, 'id' | 'month_id'>[],
): string {
  const category = categories.find((c) => c.id === cover.category_id);
  return category && category.month_id === null ? category.id : '';
}

/** Dónde se apunta el pago según su fecha: en el mes de G o en uno posterior (que ya exista). */
export type RepayTarget =
  | { kind: 'same'; month: Pick<Month, 'id' | 'ym' | 'closed'> }
  | { kind: 'later'; month: Pick<Month, 'id' | 'ym' | 'closed'> };

export type RepayTargetResult = { ok: true; target: RepayTarget } | { ok: false; error: string };

/**
 * Valida la fecha del pago y elige el camino (§8.8). `expenseMonth`: el mes de G (y de K).
 * `months`: los que existen. `coverDate`: la fecha de K.
 *
 * Si el mes de G se abrió por adelantado (aún no ha empezado, o G tiene fecha de un mes anterior),
 * también vale una fecha anterior a su mes: el pago se apunta en el mes de G igualmente.
 */
export function repayTarget(
  date: string,
  expenseMonth: Pick<Month, 'id' | 'ym' | 'closed'>,
  months: readonly Pick<Month, 'id' | 'ym' | 'closed'>[],
  coverDate: string,
  today: Date = new Date(),
): RepayTargetResult {
  if (!isoDate(date)) return { ok: false, error: 'Escribe la fecha del pago.' };
  const ym = ymOfDate(date);
  const first = Math.min(expenseMonth.ym, ymOfDate(coverDate), ymFromDate(today));
  if (ym < first) {
    const why = first === expenseMonth.ym ? ', el mes del gasto' : '';
    return { ok: false, error: `No puede ser antes de ${ymLabel(first)}${why}.` };
  }
  const same = ym <= expenseMonth.ym;
  const month = same ? expenseMonth : months.find((m) => m.ym === ym);
  if (!month) return { ok: false, error: `Abre antes ${ymLabel(ym)}.` };
  if (month.closed) return { ok: false, error: `${ymLabel(month.ym)} está cerrado.` };
  return { ok: true, target: { kind: same ? 'same' : 'later', month } };
}

/** Lo que hay que escribir, en una sola operación atómica. */
export type RepayPlan =
  | {
      kind: 'same';
      /** K pasa a cobrado con esta fecha. */
      coverId: string;
      date: string;
      repayment: RepaymentRow;
    }
  | {
      kind: 'later';
      month_id: string;
      category_id: string;
      date: string;
      group: string;
      /** Ingreso I (cobrado, −X). */
      income: { amount: number; concept: string };
      /** Ajuste J (interno, +X). */
      offset: { amount: number; concept: string };
      repayment: RepaymentRow;
    };

/** El abono R: +X, pagado, que devuelve A. */
export type RepaymentRow = Omit<DebtPayment, 'id' | 'repays_payment_id'> & {
  repays_payment_id: string;
};

export interface RepayInput {
  cover: RepayCover | undefined;
  /** El abono A de la compensación. */
  payment: DebtPayment | undefined;
  debt: Pick<Debt, 'name'> | undefined;
  /** Todos los abonos (para saber si ya está devuelto). */
  payments: readonly Pick<DebtPayment, 'repays_payment_id'>[];
  months: readonly Pick<Month, 'id' | 'ym' | 'closed'>[];
  categories: readonly Pick<Category, 'id' | 'month_id' | 'active'>[];
  /** Fecha del pago (ISO). */
  date: string;
  /** Categoría de I y J (solo en un mes posterior). */
  categoryId: string | null;
  /** Grupos que ya hay en la categoría de destino del mes del pago (para no repetir nombre). */
  takenGroups?: readonly string[];
}

export type RepayResult = { ok: true; plan: RepayPlan } | { ok: false; error: string };

/** Plan de «Me lo ha pagado», o el error que lo impide. Lo usan los dos Repos. */
export function planRepay(input: RepayInput, today: Date = new Date()): RepayResult {
  const { cover, payment, debt } = input;
  if (!cover || !payment || !debt || cover.covers_movement_id === null) {
    return { ok: false, error: 'Este abono no es la parte de otra persona en un gasto.' };
  }
  if (isRepaid(input.payments, payment.id)) {
    return { ok: false, error: `${debt.name.trim()} ya te pagó su parte.` };
  }
  const expenseMonth = input.months.find((m) => m.id === cover.month_id);
  if (!expenseMonth) return { ok: false, error: 'No existe el mes del gasto.' };
  const where = repayTarget(input.date, expenseMonth, input.months, cover.date, today);
  if (!where.ok) return where;
  const share = coverShare(cover);
  const { month } = where.target;
  const repayment: RepaymentRow = {
    debt_id: payment.debt_id,
    ym: month.ym,
    amount: share,
    status: 'pagado',
    concept: payment.concept,
    repays_payment_id: payment.id,
  };
  if (where.target.kind === 'same') {
    return { ok: true, plan: { kind: 'same', coverId: cover.id, date: input.date, repayment } };
  }
  const category = input.categories.find((c) => c.id === input.categoryId);
  if (!category || (category.month_id !== null && category.month_id !== month.id)) {
    return { ok: false, error: 'Elige una categoría.' };
  }
  return {
    ok: true,
    plan: {
      kind: 'later',
      month_id: month.id,
      category_id: category.id,
      date: input.date,
      group: repayGroupName(payment.concept, debt, input.takenGroups),
      income: { amount: -share + 0, concept: repayIncomeConcept(debt) },
      offset: { amount: share, concept: repayOffsetConcept(expenseMonth.ym) },
      repayment,
    },
  };
}

/** Texto de lo que va a pasar, debajo de la fecha (§8.8). */
export function repayPreview(
  target: RepayTarget,
  cover: Pick<Movement, 'amount' | 'date'> & { concept: string },
  debt: Pick<Debt, 'name'>,
  expenseYm: number,
  date: string,
): string {
  const share = coverShare(cover);
  const owe = `${debt.name.trim()} dejará de deberte ${eur(share)}.`;
  if (target.kind === 'same') {
    return `«${cover.concept}» pasará a cobrado el ${dayMonth(date)}. ${owe}`;
  }
  return (
    `En ${ymLabel(target.month.ym)} se apuntarán un ingreso de ${eur(share)} y un ajuste ` +
    `interno de +${eur(share)}, que suman 0: ${ymLabel(expenseYm)} no cambia. ${owe}`
  );
}

/** Error al cambiar una parte ya devuelta (borrar G, quitar a la persona, cambiar su parte…). */
export const repaidLockError = (debt: Pick<Debt, 'name'> | undefined): string =>
  `${debt?.name.trim() ?? 'Esa persona'} ya te pagó su parte: deshaz antes «Me lo ha pagado».`;

/**
 * Error, o null, al dejar un gasto con estas personas (`next`): cada parte ya devuelta tiene que
 * seguir con la misma deuda y el mismo importe (§8.8).
 */
export function coversLockError(
  covers: readonly Pick<Movement, 'amount' | 'debt_payment_id'>[],
  payments: readonly Pick<DebtPayment, 'id' | 'debt_id' | 'repays_payment_id'>[],
  debts: readonly Pick<Debt, 'id' | 'name'>[],
  next: readonly { debt_id: string; amount: number }[] | null,
): string | null {
  for (const k of covers) {
    const a = payments.find((p) => p.id === k.debt_payment_id);
    if (!a || !isRepaid(payments, a.id)) continue;
    const kept = next?.find((c) => c.debt_id === a.debt_id);
    if (!kept || Math.abs(kept.amount - coverShare(k)) > 0.001) {
      return repaidLockError(debts.find((d) => d.id === a.debt_id));
    }
  }
  return null;
}

/** Qué pieza de una devolución es un movimiento (para bloquear cambios y para la pantalla). */
export type RepayPiece = 'income' | 'offset' | null;

/** I (ingreso enlazado a una devolución R) o J (su ajuste). */
export function repayPieceOf(
  m: Pick<Movement, 'debt_payment_id' | 'offsets_movement_id'>,
  payments: readonly Pick<DebtPayment, 'id' | 'repays_payment_id'>[],
): RepayPiece {
  if (m.offsets_movement_id !== null) return 'offset';
  const p = m.debt_payment_id ? payments.find((x) => x.id === m.debt_payment_id) : undefined;
  return p?.repays_payment_id ? 'income' : null;
}

/** Error al guardar I o J con otro importe, categoría, estado o mes; null si no cambia nada de eso. */
export function repayPieceEditError(
  existing: Pick<Movement, 'amount' | 'category_id' | 'status' | 'month_id'>,
  next: Pick<Movement, 'amount' | 'category_id' | 'status' | 'month_id'>,
): string | null {
  const same =
    Math.abs(existing.amount - next.amount) < 0.001 &&
    existing.category_id === next.category_id &&
    existing.status === next.status &&
    existing.month_id === next.month_id;
  return same ? null : 'Es la devolución de una parte: no se cambia aquí; usa «Deshacer».';
}

export const REPAY_OFFSET_DELETE_ERROR = 'El ajuste va con su ingreso: usa «Deshacer».';

/** Lo que hay que deshacer (§8.8). */
export type UndoRepayPlan =
  | { kind: 'same'; repaymentId: string; coverId: string; expenseId: string }
  | { kind: 'later'; repaymentId: string; incomeId: string | null };

/**
 * Plan de "Deshacer" a partir del abono A o de su devolución R. `movements`: al menos K (la
 * compensación de A) e I (el ingreso de R), de cualquier mes.
 */
export function planUndoRepay(
  paymentId: string,
  payments: readonly Pick<DebtPayment, 'id' | 'repays_payment_id' | 'ym'>[],
  movements: readonly Pick<
    Movement,
    'id' | 'month_id' | 'debt_payment_id' | 'covers_movement_id' | 'status'
  >[],
  months: readonly Pick<Month, 'id' | 'ym' | 'closed'>[],
): { ok: true; plan: UndoRepayPlan } | { ok: false; error: string } {
  const r =
    payments.find((p) => p.id === paymentId && p.repays_payment_id) ??
    payments.find((p) => p.repays_payment_id === paymentId);
  if (!r?.repays_payment_id) return { ok: false, error: 'Esa parte no está pagada.' };
  const income = movements.find((m) => m.debt_payment_id === r.id);
  const cover = movements.find(
    (m) => m.debt_payment_id === r.repays_payment_id && m.covers_movement_id !== null,
  );
  // En el mismo mes no hay ingreso aparte: es K, ya cobrada.
  const same = !income && cover !== undefined && cover.status === 'cobrado';
  const monthId = income?.month_id ?? cover?.month_id;
  const month = months.find((m) => m.id === monthId) ?? months.find((m) => m.ym === r.ym);
  if (month?.closed) return { ok: false, error: `${ymLabel(month.ym)} está cerrado.` };
  if (same && cover.covers_movement_id) {
    return {
      ok: true,
      plan: {
        kind: 'same',
        repaymentId: r.id,
        coverId: cover.id,
        expenseId: cover.covers_movement_id,
      },
    };
  }
  return { ok: true, plan: { kind: 'later', repaymentId: r.id, incomeId: income?.id ?? null } };
}

/**
 * Cuándo se pagó una parte, para mostrarlo: "21/12" (mismo mes: la fecha de K, ya cobrada) o la
 * fecha del ingreso I si se conoce; si no, el mes de R ("enero 2027"). null si no está pagada.
 */
export function repaidWhen(
  paymentId: string,
  payments: readonly Pick<DebtPayment, 'id' | 'ym' | 'repays_payment_id'>[],
  movements: readonly Pick<
    Movement,
    'debt_payment_id' | 'covers_movement_id' | 'status' | 'date'
  >[],
): string | null {
  const r = repaymentOf(payments, paymentId);
  if (!r) return null;
  const income = movements.find((m) => m.debt_payment_id === r.id);
  if (income) return dayMonth(income.date);
  const cover = movements.find(
    (m) => m.debt_payment_id === paymentId && m.covers_movement_id !== null,
  );
  return cover?.status === 'cobrado' ? dayMonth(cover.date) : ymLabel(r.ym);
}

/**
 * Movimiento del Mes que enseña "Ver en el mes" para un abono: el suyo (K para A, I para R) o, si
 * R se pagó en el mismo mes que el gasto, la compensación K del abono que devuelve. null si no hay.
 */
export function paymentMovementId(
  payment: Pick<DebtPayment, 'id' | 'repays_payment_id'>,
  movements: readonly Pick<Movement, 'id' | 'debt_payment_id'>[],
): string | null {
  const of = (id: string | null | undefined) =>
    id ? movements.find((m) => m.debt_payment_id === id)?.id : undefined;
  return of(payment.id) ?? of(payment.repays_payment_id) ?? null;
}

/**
 * Abonos A de una deuda que son partes de otra persona aún sin devolver. `coverPaymentIds`: los
 * abonos que tienen compensación K (de cualquier mes).
 */
export function unrepaidParts<P extends Pick<DebtPayment, 'id' | 'debt_id' | 'repays_payment_id'>>(
  debtId: string,
  payments: readonly P[],
  coverPaymentIds: readonly string[],
): P[] {
  const covers = new Set(coverPaymentIds);
  return payments.filter(
    (p) => p.debt_id === debtId && covers.has(p.id) && !isRepaid(payments, p.id),
  );
}

/** Aviso del bloque de §11 al cobrar un abono de alguien con partes sin devolver. */
export const UNREPAID_PARTS_HINT =
  'Si es la devolución de su parte de un gasto, usa «Me lo ha pagado» en ese gasto: así no cuenta dos veces.';
