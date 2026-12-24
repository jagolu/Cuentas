// Acciones de la pantalla Atrasos (spec 07 §5 y §6) que tocan abonos y sus movimientos del Mes.
import type {
  Addable,
  Debt,
  DebtFields,
  DebtPayment,
  JarChoice,
  Movement,
  NewDebtPayment,
} from '../domain';
import {
  canDeleteDebt,
  chargedDate,
  debtMovementAmount,
  debtPaymentConcept,
  debtPaymentMovement,
  nextSort,
  paidAction,
  ymOfDate,
} from '../domain';
import type { Repo } from './Repo';

/** El movimiento `previsto` enlazado a un abono, si lo tiene. */
export const linkedPrevisto = (
  movements: readonly Movement[],
  paymentId: string,
): Movement | undefined =>
  movements.find((m) => m.debt_payment_id === paymentId && m.status === 'previsto');

/**
 * Nueva deuda (al final de la lista) con sus abonos planificados, o pagada con una hucha (spec 07
 * §9.1). Si el enlace con la hucha falla, la deuda recién creada se borra.
 */
export async function createDebt(
  repo: Repo,
  fields: DebtFields,
  plan: readonly Omit<NewDebtPayment, 'debt_id'>[],
  jar: JarChoice | null = null,
): Promise<{ id: string; paymentIds: string[] }> {
  const debts = await repo.listDebts();
  const id = await repo.saveDebt({ ...fields, closed: false, sort: nextSort(debts) });
  if (jar) {
    try {
      await repo.linkDebtJar(id, jar.recurringId, jar.firstYm);
    } catch (e) {
      await repo.deleteDebt(id);
      throw e;
    }
    return { id, paymentIds: [] };
  }
  const paymentIds: string[] = [];
  for (const p of plan) paymentIds.push(await repo.saveDebtPayment({ ...p, debt_id: id }));
  return { id, paymentIds };
}

/**
 * "Borrar" la deuda desde Atrasos (spec 07 §6): solo si está saldada (resto 0 y sin abonos
 * pendientes). Se quita de Atrasos con sus abonos; los meses no se tocan.
 */
export async function deleteSettledDebt(
  repo: Repo,
  debt: Pick<Debt, 'id' | 'total'>,
  payments: readonly DebtPayment[],
): Promise<void> {
  if (!canDeleteDebt(debt, payments)) {
    throw new Error('Solo se puede borrar una deuda con resto 0 y sin abonos pendientes.');
  }
  await repo.deleteDebt(debt.id);
}

/**
 * "Pagado" con el importe real. Con un previsto enlazado, ese movimiento pasa a cobrado (con la
 * fecha de hoy si su mes no ha pasado, `chargedDate`) y el Repo sincroniza el abono. Devuelve `'replan'`
 * si pagó de menos: el abono sigue pendiente y toca abrir Replanificar.
 */
export async function markPaymentPaid(
  repo: Repo,
  debt: Pick<Debt, 'direction'>,
  payment: DebtPayment,
  paid: number,
  linked: Movement | undefined,
  today: Date = new Date(),
): Promise<'done' | 'replan'> {
  const action = paidAction(payment.amount, paid);
  if (linked) {
    const { id, month_id, category_id, date, concept, recurring_id } = linked;
    await repo.saveMovement({
      id,
      month_id,
      category_id,
      date: chargedDate(date, Math.max(payment.ym, ymOfDate(date)), today),
      concept,
      recurring_id,
      amount: debtMovementAmount(debt.direction, paid),
      status: 'cobrado',
    });
  } else if (action === 'paid') {
    await repo.saveDebtPayment({ ...payment, status: 'pagado' });
  } else if (action === 'overpaid') {
    // El exceso se descuenta de los pendientes posteriores; el modo da igual.
    await repo.replanDebtPayment(payment.id, paid, 'extra');
  }
  return action === 'short' ? 'replan' : 'done';
}

/** Tras "No ha pagado" (abono pagado con 0): su previsto ya no va a llegar y se borra. */
export async function noPayment(repo: Repo, linked: Movement | undefined): Promise<void> {
  if (linked) await repo.deleteMovement(linked.id);
}

/** "Perdonar": cuenta como pagado sin mover dinero, así que su previsto se borra. */
export async function forgivePayment(
  repo: Repo,
  payment: DebtPayment,
  linked: Movement | undefined,
): Promise<void> {
  await repo.saveDebtPayment({ ...payment, status: 'perdonado' });
  if (linked) await repo.deleteMovement(linked.id);
}

/** "Borrar" el abono; su previsto se borra o se queda en su mes sin enlace. */
export async function deletePayment(
  repo: Repo,
  payment: DebtPayment,
  linked: Movement | undefined,
  alsoMovement: boolean,
): Promise<void> {
  if (linked && alsoMovement) await repo.deleteMovement(linked.id);
  await repo.deleteDebtPayment(payment.id);
}

/**
 * "Editar" mes, importe y concepto. El previsto enlazado sigue al abono; si cambia de mes, se
 * borra (y en su mes nuevo se ofrece "Añadir al mes"). Si es la cuota de una hucha (spec 07 §9),
 * conserva su concepto y, si el abono cambia de mes, no se borra: solo pierde el enlace.
 */
export async function updatePayment(
  repo: Repo,
  debt: Pick<Debt, 'name' | 'direction'>,
  payment: DebtPayment,
  values: Pick<DebtPayment, 'ym' | 'amount' | 'concept'>,
  linked: Movement | undefined,
): Promise<void> {
  const next = { ...payment, ...values };
  await repo.saveDebtPayment(next);
  if (!linked || payment.status !== 'pendiente') return;
  const { id, month_id, category_id, date, recurring_id, status } = linked;
  if (next.ym !== payment.ym) {
    if (recurring_id) {
      await repo.saveMovement({
        id,
        month_id,
        category_id,
        date,
        recurring_id,
        status,
        amount: linked.amount,
        concept: linked.concept,
        debt_payment_id: null,
      });
    } else {
      await repo.deleteMovement(linked.id);
    }
    return;
  }
  await repo.saveMovement({
    id,
    month_id,
    category_id,
    date,
    recurring_id,
    status,
    amount: debtMovementAmount(debt.direction, next.amount),
    concept: recurring_id ? linked.concept : debtPaymentConcept(debt, next),
  });
}

/** "Añadir al mes": un previsto por abono en su mes abierto. Devuelve cuántos se crearon. */
export async function addPaymentsToMonth(
  repo: Repo,
  debt: Pick<Debt, 'name' | 'direction' | 'category_id'>,
  items: readonly Addable[],
): Promise<number> {
  for (const { payment, month } of items) {
    await repo.saveMovement(debtPaymentMovement(debt, payment, month));
  }
  return items.length;
}
