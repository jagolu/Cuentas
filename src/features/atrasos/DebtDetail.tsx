import { useState } from 'react';
import { Link } from 'react-router';
import {
  addPaymentsToMonth,
  deletePayment,
  deleteSettledDebt,
  forgivePayment,
  linkedPrevisto,
  noPayment,
} from '../../data/debtActions';
import { useRepo } from '../../data/RepoContext';
import type {
  Category,
  Debt,
  DebtPayment,
  Month,
  Movement,
  PaymentView,
  Recurring,
} from '../../domain';
import {
  addableToMonth,
  canDeleteDebt,
  dayMonth,
  debtSummary,
  defaultPlanStart,
  eur,
  paymentMovementId,
  paymentView,
  repaidWhen,
  repaymentOf,
  savedCoversOf,
  ymLabel,
} from '../../domain';
import { focusState } from '../month/focusMovement';
import { DebtForm } from './DebtForm';
import { JarLinkForm } from './JarLinkForm';
import { PaidForm } from './PaidForm';
import { PaymentForm } from './PaymentForm';
import { PlanForm } from './PlanForm';
import { RepayFields } from './RepayFields';
import { ReplanModal } from './ReplanModal';

interface Props {
  debt: Debt;
  debts: Debt[];
  /** Todos los abonos (Replanificar los necesita). */
  payments: DebtPayment[];
  /** Movimientos enlazados a abonos. */
  debtMovements: Movement[];
  months: Month[];
  categories: Category[];
  /** Recurrentes: la hucha que paga la deuda y las que se pueden elegir (spec 07 §9). */
  recurring: Recurring[];
  /** Mes natural actual. */
  ym: number;
  onBack(): void;
  onChanged(): void;
}

type Dialog =
  | { kind: 'payment'; payment?: DebtPayment }
  | { kind: 'plan' }
  | { kind: 'paid'; payment: DebtPayment }
  /** `noPay`: "No ha pagado". `saved`: el movimiento ya se guardó (cerrar no cancela). */
  | { kind: 'replan'; payment: DebtPayment; paid: number; noPay: boolean; saved: boolean }
  | { kind: 'debt' }
  | { kind: 'jar' };

const CHIP: Record<PaymentView, string> = {
  pendiente: 'chip chip--previsto',
  atrasado: 'chip chip--atrasado',
  pagado: 'chip chip--pagado',
  perdonado: 'chip chip--muted',
};

/** "Ver en el mes": abre el mes del abono y resalta allí su pago (spec 03 § "Ver en el mes"). */
function SeeInMonth({ payment, movements }: { payment: DebtPayment; movements: Movement[] }) {
  return (
    <Link
      className="button"
      to={`/mes/${payment.ym}`}
      state={focusState(paymentMovementId(payment, movements))}
    >
      Ver en el mes
    </Link>
  );
}

/** Detalle de una deuda (spec 07 §6): datos, avisos, abonos y sus acciones. */
export function DebtDetail({
  debt,
  debts,
  payments,
  debtMovements,
  months,
  categories,
  recurring,
  ym,
  onBack,
  onChanged,
}: Props) {
  const repo = useRepo();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  /** Abono A con «Me lo ha pagado» desplegado (spec 07 §8.8). */
  const [repaying, setRepaying] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const own = payments.filter((p) => p.debt_id === debt.id);
  const summary = debtSummary(debt, payments, ym);
  const linkedIds = debtMovements.map((m) => m.debt_payment_id ?? '');
  const addable = addableToMonth(debt, payments, months, linkedIds);
  const addableIds = new Set(addable.map((a) => a.payment.id));
  const purgedYms = new Set(months.filter((m) => m.snapshot).map((m) => m.ym));
  const category = categories.find((c) => c.id === debt.category_id);
  /** Hucha que paga la deuda (spec 07 §9). */
  const jar = recurring.find((r) => r.id === debt.recurring_id);
  const deactivateJar = () =>
    jar ? repo.saveRecurring({ ...jar, active: false }) : Promise.resolve('');
  const previsto = (p: DebtPayment) => linkedPrevisto(debtMovements, p.id);
  const hasMovement = (p: DebtPayment) => debtMovements.some((m) => m.debt_payment_id === p.id);
  /** Compensación de un pago por otra persona (spec 07 §8): su abono solo se ve o se quita. */
  const coverFor = (p: DebtPayment) =>
    debtMovements.find((m) => m.debt_payment_id === p.id && m.covers_movement_id !== null);
  /** Quita solo la parte de esta persona; las demás del mismo gasto siguen (spec 07 §8.6). */
  const uncover = (expenseId: string) =>
    repo.setMovementCovers(
      expenseId,
      savedCoversOf(debtMovements, payments, expenseId).filter((c) => c.debt_id !== debt.id),
    );
  /** Solo se borra saldada: resto 0 y sin abonos pendientes (spec 07 §6). */
  const canDelete = canDeleteDebt(debt, payments);

  async function run(action: () => Promise<unknown>, after: () => void = onChanged) {
    setBusy(true);
    setError(null);
    try {
      await action();
      setConfirm(null);
      after();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo completar la acción.');
    } finally {
      setBusy(false);
    }
  }

  const close = () => setDialog(null);
  const doneAndReload = () => {
    setDialog(null);
    onChanged();
  };

  return (
    <section className="atrasos">
      <button className="button atrasos__back" type="button" onClick={onBack}>
        ← Atrasos
      </button>
      <h1>{debt.name}</h1>

      <div className="card">
        <dl className="summary__foot">
          <div>
            <dt>{debt.direction === 'me_deben' ? 'Me debe' : 'Le debo'}</dt>
            <dd>{eur(debt.total)}</dd>
          </div>
          <div>
            <dt>Pagado</dt>
            <dd>{eur(summary.paid)}</dd>
          </div>
          <div>
            <dt>Resto</dt>
            <dd>{eur(summary.remaining)}</dd>
          </div>
          <div>
            <dt>Categoría en el Mes</dt>
            <dd>{jar ? 'la de la hucha' : (category?.name ?? 'ninguna')}</dd>
          </div>
        </dl>
        {debt.note && <p className="month-settings__hint">{debt.note}</p>}
        {jar ? (
          <div className="summary__warn">
            <span>
              Se paga con la hucha «{jar.concept}» · {eur(jar.amount)}/mes
              {!jar.active && ' (inactiva)'}
            </span>
            <button
              className="button"
              type="button"
              disabled={busy}
              onClick={() => setConfirm('unlink')}
            >
              Dejar de pagar con la hucha
            </button>
          </div>
        ) : (
          !category && (
            <p className="month-settings__hint">Sin categoría, sus abonos no entran en el Mes.</p>
          )
        )}
        {confirm === 'unlink' && (
          <div className="mov-form__confirm" role="alert">
            <span>
              ¿Dejar de pagar «{debt.name}» con la hucha? Los abonos se quedan como están y las
              cuotas previstas pierden el enlace.
            </span>
            <button
              className="button button--danger"
              type="button"
              disabled={busy}
              onClick={() => void run(() => repo.unlinkDebtJar(debt.id))}
            >
              Sí, dejar de pagar
            </button>
            <button
              className="button"
              type="button"
              disabled={busy}
              onClick={() => setConfirm(null)}
            >
              Cancelar
            </button>
          </div>
        )}
        {jar?.active && summary.remaining <= 0 && confirm !== 'close' && (
          <div className="summary__warn" role="status">
            <span>La deuda ya está pagada. ¿Desactivar la hucha?</span>
            <button
              className="button"
              type="button"
              disabled={busy}
              onClick={() => void run(deactivateJar)}
            >
              Desactivar la hucha
            </button>
          </div>
        )}
        {debt.closed && <span className="chip chip--muted atrasos__closed">saldada</span>}
        {summary.unplanned !== 0 && (
          <p className="summary__warn" role="status">
            {summary.unplanned > 0
              ? `Faltan ${eur(summary.unplanned)} por planificar`
              : `Sobran ${eur(-summary.unplanned)} planificados`}
          </p>
        )}
        {summary.overdue !== 0 && (
          <p className="atrasos__overdue" role="status">
            Atrasado {eur(summary.overdue)}
          </p>
        )}
        {addable.length > 0 && (
          <div className="summary__warn">
            <span>
              {addable.length === 1
                ? '1 abono de un mes abierto sin añadir al Mes'
                : `${addable.length} abonos de meses abiertos sin añadir al Mes`}
            </span>
            <button
              className="button"
              type="button"
              disabled={busy}
              onClick={() => void run(() => addPaymentsToMonth(repo, debt, addable))}
            >
              {addable.length === 1 ? 'Añadir al mes' : 'Añadir todos'}
            </button>
          </div>
        )}
      </div>

      <h2 className="section-title">Abonos ({own.length})</h2>
      {own.length === 0 ? (
        <p className="placeholder">Sin abonos.</p>
      ) : (
        <ul className="atrasos__payments">
          {own.map((p) => {
            const view = paymentView(p, ym);
            const linked = previsto(p);
            const pending = p.status === 'pendiente';
            const cover = coverFor(p);
            /** Los datos de su mes se borraron (spec 08): no hay mes que ver. */
            const purged = purgedYms.has(p.ym);
            // «Me lo ha pagado» (spec 07 §8.8): R devuelve A.
            const repayment = repaymentOf(payments, p.id);
            const repaidOn = repaidWhen(p.repays_payment_id ?? p.id, payments, debtMovements);
            return (
              <li className="card atrasos__payment" key={p.id}>
                <div className="atrasos__payment-head">
                  <span className="settings-row__name">
                    <span className="atrasos__month">{ymLabel(p.ym)}</span>
                    <span className={CHIP[view]}>{view}</span>
                    {!purged && (hasMovement(p) || p.repays_payment_id) && (
                      <span title="Tiene movimiento en el Mes" aria-label="con movimiento">
                        🔗
                      </span>
                    )}
                  </span>
                  <span className={`mov__amount${p.amount < 0 ? ' mov__amount--in' : ''}`}>
                    {eur(p.amount)}
                  </span>
                </div>
                {p.concept && <span className="month-settings__hint">{p.concept}</span>}
                {p.repays_payment_id ? (
                  <>
                    <span className="month-settings__hint">te pagó su parte · {repaidOn}</span>
                    <div className="atrasos__actions">
                      {!purged && <SeeInMonth payment={p} movements={debtMovements} />}
                      <button
                        className="button"
                        type="button"
                        disabled={busy}
                        onClick={() => void run(() => repo.undoRepayCover(p.id))}
                      >
                        Deshacer
                      </button>
                    </div>
                  </>
                ) : cover ? (
                  <>
                    <span className="month-settings__hint">
                      {/* Ya cobrada, K tiene la fecha del pago: se muestra el mes del gasto. */}
                      pagado por ti ·{' '}
                      {cover.status === 'interno' ? dayMonth(cover.date) : ymLabel(p.ym)}
                      {repayment && ` · te lo pagó · ${repaidOn}`}
                    </span>
                    {repaying === p.id ? (
                      <RepayFields
                        cover={cover}
                        paymentId={p.id}
                        debt={debt}
                        onDone={() => {
                          setRepaying(null);
                          onChanged();
                        }}
                        onCancel={() => setRepaying(null)}
                      />
                    ) : (
                      <div className="atrasos__actions">
                        {!purged && <SeeInMonth payment={p} movements={debtMovements} />}
                        {repayment ? (
                          <button
                            className="button"
                            type="button"
                            disabled={busy}
                            onClick={() => void run(() => repo.undoRepayCover(p.id))}
                          >
                            Deshacer «Me lo ha pagado»
                          </button>
                        ) : (
                          <>
                            <button
                              className="button"
                              type="button"
                              disabled={busy}
                              onClick={() => setRepaying(p.id)}
                            >
                              Me lo ha pagado
                            </button>
                            <button
                              className="button button--danger-outline"
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirm(p.id)}
                            >
                              Borrar
                            </button>
                          </>
                        )}
                      </div>
                    )}
                    {confirm === p.id && (
                      <div className="mov-form__confirm" role="alert">
                        <span>
                          ¿Quitar {eur(-p.amount)} de lo que te debe?{' '}
                          {purged
                            ? `El resumen guardado de ${ymLabel(p.ym)} no cambia.`
                            : `El gasto se queda en ${ymLabel(p.ym)} y esta parte vuelve a contar como gasto tuyo.`}
                        </span>
                        <button
                          className="button button--danger"
                          type="button"
                          disabled={busy}
                          onClick={() => void run(() => uncover(cover.covers_movement_id ?? ''))}
                        >
                          Sí, quitar
                        </button>
                        <button
                          className="button"
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirm(null)}
                        >
                          Cancelar
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div className="atrasos__actions">
                      {pending && (
                        <>
                          <button
                            className="button"
                            type="button"
                            disabled={busy}
                            onClick={() => setDialog({ kind: 'paid', payment: p })}
                          >
                            Pagado
                          </button>
                          <button
                            className="button"
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              setDialog({
                                kind: 'replan',
                                payment: p,
                                paid: 0,
                                noPay: true,
                                saved: false,
                              })
                            }
                          >
                            No ha pagado
                          </button>
                          <button
                            className="button"
                            type="button"
                            disabled={busy}
                            onClick={() => void run(() => forgivePayment(repo, p, linked))}
                          >
                            Perdonar
                          </button>
                          {addableIds.has(p.id) && (
                            <button
                              className="button"
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void run(() =>
                                  addPaymentsToMonth(
                                    repo,
                                    debt,
                                    addable.filter((a) => a.payment.id === p.id),
                                  ),
                                )
                              }
                            >
                              Añadir al mes
                            </button>
                          )}
                        </>
                      )}
                      <button
                        className="button"
                        type="button"
                        disabled={busy}
                        onClick={() => setDialog({ kind: 'payment', payment: p })}
                      >
                        Editar
                      </button>
                      <button
                        className="button button--danger-outline"
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirm(p.id)}
                      >
                        Borrar
                      </button>
                    </div>
                    {confirm === p.id && (
                      <div className="mov-form__confirm" role="alert">
                        {linked ? (
                          <>
                            <span>Tiene un previsto en {ymLabel(p.ym)}. ¿Lo borro también?</span>
                            <button
                              className="button button--danger"
                              type="button"
                              disabled={busy}
                              onClick={() => void run(() => deletePayment(repo, p, linked, true))}
                            >
                              Borrar los dos
                            </button>
                            <button
                              className="button"
                              type="button"
                              disabled={busy}
                              onClick={() => void run(() => deletePayment(repo, p, linked, false))}
                            >
                              Solo el abono
                            </button>
                          </>
                        ) : (
                          <>
                            <span>¿Borrar el abono de {ymLabel(p.ym)}?</span>
                            <button
                              className="button button--danger"
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void run(() => deletePayment(repo, p, undefined, false))
                              }
                            >
                              Sí, borrar
                            </button>
                          </>
                        )}
                        <button
                          className="button"
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirm(null)}
                        >
                          Cancelar
                        </button>
                      </div>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="atrasos__actions atrasos__debt-actions">
        <button
          className="button button--primary"
          type="button"
          disabled={busy}
          onClick={() => setDialog({ kind: 'payment' })}
        >
          + Abono
        </button>
        {summary.unplanned > 0 && (
          <button
            className="button"
            type="button"
            disabled={busy}
            onClick={() => setDialog({ kind: 'plan' })}
          >
            Planificar cuotas
          </button>
        )}
        {!jar && debt.direction === 'debo' && !debt.closed && (
          <button
            className="button"
            type="button"
            disabled={busy}
            onClick={() => setDialog({ kind: 'jar' })}
          >
            Pagar con una hucha
          </button>
        )}
        <button
          className="button"
          type="button"
          disabled={busy}
          onClick={() => setDialog({ kind: 'debt' })}
        >
          Editar
        </button>
        {debt.closed ? (
          <button
            className="button"
            type="button"
            disabled={busy}
            onClick={() => void run(() => repo.saveDebt({ ...debt, closed: false }))}
          >
            Reabrir
          </button>
        ) : (
          summary.remaining === 0 && (
            <button
              className="button"
              type="button"
              disabled={busy}
              onClick={() =>
                jar?.active
                  ? setConfirm('close')
                  : void run(() => repo.saveDebt({ ...debt, closed: true }))
              }
            >
              Cerrar
            </button>
          )
        )}
        <button
          className="button button--danger-outline"
          type="button"
          disabled={busy || !canDelete}
          onClick={() => setConfirm('debt')}
        >
          Borrar
        </button>
      </div>
      {!canDelete && (
        <p className="month-settings__hint">
          Solo se puede borrar cuando el resto es 0 y no queda ningún abono pendiente.
        </p>
      )}
      {confirm === 'close' && jar && (
        <div className="mov-form__confirm" role="alert">
          <span>¿Desactivar también la hucha «{jar.concept}»? Ya no hace falta.</span>
          <button
            className="button button--primary"
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await repo.saveDebt({ ...debt, closed: true });
                await deactivateJar();
              })
            }
          >
            Cerrar y desactivar
          </button>
          <button
            className="button"
            type="button"
            disabled={busy}
            onClick={() => void run(() => repo.saveDebt({ ...debt, closed: true }))}
          >
            Solo cerrar
          </button>
          <button className="button" type="button" disabled={busy} onClick={() => setConfirm(null)}>
            Cancelar
          </button>
        </div>
      )}
      {confirm === 'debt' && (
        <div className="mov-form__confirm" role="alert">
          <span>
            ¿Borrar «{debt.name}» y sus {own.length} abonos de Atrasos? Los meses no se tocan: sus
            movimientos se quedan como están, sin enlace. No se puede deshacer.
          </span>
          <button
            className="button button--danger"
            type="button"
            disabled={busy || !canDelete}
            onClick={() => void run(() => deleteSettledDebt(repo, debt, payments), onBack)}
          >
            Sí, borrar
          </button>
          <button className="button" type="button" disabled={busy} onClick={() => setConfirm(null)}>
            Cancelar
          </button>
        </div>
      )}

      {dialog?.kind === 'payment' && (
        <PaymentForm
          debt={debt}
          ym={defaultPlanStart(payments, debt.id, ym)}
          payment={dialog.payment}
          linked={dialog.payment && previsto(dialog.payment)}
          onClose={close}
          onDone={doneAndReload}
        />
      )}
      {dialog?.kind === 'plan' && (
        <PlanForm
          debt={debt}
          amount={summary.unplanned}
          startYm={defaultPlanStart(payments, debt.id, ym)}
          onClose={close}
          onDone={doneAndReload}
        />
      )}
      {dialog?.kind === 'paid' && (
        <PaidForm
          debt={debt}
          payment={dialog.payment}
          linked={previsto(dialog.payment)}
          onClose={close}
          onDone={doneAndReload}
          onShort={(paid) =>
            setDialog({
              kind: 'replan',
              payment: dialog.payment,
              paid,
              noPay: false,
              // Con previsto, el movimiento ya pasó a cobrado.
              saved: Boolean(previsto(dialog.payment)),
            })
          }
        />
      )}
      {dialog?.kind === 'replan' && (
        <ReplanModal
          debt={debt}
          payment={dialog.payment}
          payments={payments}
          paid={dialog.paid}
          onCancel={dialog.saved ? undefined : close}
          onDone={() => {
            const linked = dialog.noPay ? previsto(dialog.payment) : undefined;
            setDialog(null);
            void run(() => noPayment(repo, linked));
          }}
        />
      )}
      {dialog?.kind === 'debt' && (
        <DebtForm
          debts={debts}
          categories={categories}
          recurring={recurring}
          months={months}
          ym={ym}
          debt={debt}
          onClose={close}
          onDone={doneAndReload}
        />
      )}
      {dialog?.kind === 'jar' && (
        <JarLinkForm
          debt={debt}
          debts={debts}
          recurring={recurring}
          payments={payments}
          months={months}
          ym={ym}
          onClose={close}
          onDone={doneAndReload}
        />
      )}
    </section>
  );
}
