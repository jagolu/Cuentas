import { useId, useState } from 'react';
import { Modal } from '../../components/Modal';
import { MoneyInput } from '../../components/MoneyInput';
import { updatePayment } from '../../data/debtActions';
import { useRepo } from '../../data/RepoContext';
import type { Debt, DebtPayment, Movement, PaymentFormValues } from '../../domain';
import { parsePaymentForm, paymentToForm } from '../../domain';
import { MonthField } from './fields';

interface Props {
  debt: Debt;
  /** Mes propuesto para un abono nuevo. */
  ym: number;
  /** Si viene, se edita; si no, "+ Abono" (pendiente). */
  payment?: DebtPayment;
  /** Previsto enlazado al abono que se edita. */
  linked?: Movement;
  onDone(): void;
  onClose(): void;
}

/** "+ Abono" o "Editar" un abono: mes, importe y concepto. */
export function PaymentForm({ debt, ym, payment, linked, onDone, onClose }: Props) {
  const repo = useRepo();
  const ids = useId();
  const [values, setValues] = useState<PaymentFormValues>(() =>
    payment
      ? paymentToForm(payment)
      : { ...paymentToForm({ ym, amount: 0, concept: '' }), amount: '' },
  );
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const result = parsePaymentForm(values);
  const errors = attempted && !result.ok ? result.errors : {};

  async function submit() {
    setAttempted(true);
    if (!result.ok) return;
    setBusy(true);
    setError(null);
    try {
      if (payment) await updatePayment(repo, debt, payment, result.value, linked);
      else await repo.saveDebtPayment({ ...result.value, debt_id: debt.id, status: 'pendiente' });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.');
      setBusy(false);
    }
  }

  return (
    <Modal title={payment ? 'Editar abono' : `Nuevo abono: ${debt.name}`} onClose={onClose}>
      <form
        className="mov-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <fieldset className="mov-form__fields" disabled={busy}>
          <MonthField
            label="Mes"
            value={values.ym}
            onChange={(v) => setValues((p) => ({ ...p, ym: v }))}
            error={errors.ym}
          />
          <MoneyInput
            label="Importe (negativo si aumenta la deuda)"
            value={values.amount}
            onChange={(v) => setValues((p) => ({ ...p, amount: v }))}
            error={errors.amount}
            autoFocus={!payment}
          />
          <div className="field">
            <label className="field__label" htmlFor={`${ids}-concept`}>
              Concepto (opcional)
            </label>
            <input
              id={`${ids}-concept`}
              className="field__input"
              type="text"
              autoComplete="off"
              placeholder={`${debt.name} (abono)`}
              value={values.concept}
              onChange={(e) => setValues((p) => ({ ...p, concept: e.target.value }))}
            />
          </div>
          {payment && linked && (
            <p className="month-settings__hint">
              Su previsto del Mes se actualiza; si cambias el mes, se borra.
            </p>
          )}
        </fieldset>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="mov-form__actions">
          <button className="button button--primary" type="submit" disabled={busy}>
            {busy ? 'Guardando…' : payment ? 'Guardar' : 'Añadir abono'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
