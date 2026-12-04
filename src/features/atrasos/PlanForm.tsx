import { useState } from 'react';
import { Modal } from '../../components/Modal';
import { useRepo } from '../../data/RepoContext';
import type { Debt, PlanFormValues } from '../../domain';
import { eur, parsePlanForm, ymLabel, ymToMonthInput } from '../../domain';
import { PlanFields } from './fields';

interface Props {
  debt: Debt;
  /** Lo que queda por planificar (resto − pendientes). */
  amount: number;
  /** Mes de inicio propuesto. */
  startYm: number;
  onDone(): void;
  onClose(): void;
}

/** "Planificar cuotas" para lo que queda sin planificar de una deuda. */
export function PlanForm({ debt, amount, startYm, onDone, onClose }: Props) {
  const repo = useRepo();
  const [values, setValues] = useState<PlanFormValues>({
    installment: '',
    start_ym: ymToMonthInput(startYm),
  });
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const result = parsePlanForm(values, amount);
  const errors = attempted && !result.ok ? result.errors : {};
  const plan = result.ok ? result.value : [];

  async function submit() {
    setAttempted(true);
    if (!result.ok) return;
    setBusy(true);
    setError(null);
    try {
      for (const p of result.value) await repo.saveDebtPayment({ ...p, debt_id: debt.id });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.');
      setBusy(false);
    }
  }

  return (
    <Modal title={`Planificar cuotas: ${debt.name}`} onClose={onClose}>
      <form
        className="mov-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <p>
          Quedan <strong>{eur(amount)}</strong> por planificar.
        </p>
        <fieldset className="mov-form__fields" disabled={busy}>
          <PlanFields values={values} onChange={setValues} errors={errors} />
        </fieldset>
        {plan.length > 0 && (
          <p className="month-settings__hint">
            {plan.length} abonos, de {ymLabel(plan[0]!.ym)} a {ymLabel(plan.at(-1)!.ym)}; el último
            de {eur(plan.at(-1)!.amount)}.
          </p>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="mov-form__actions">
          <button className="button button--primary" type="submit" disabled={busy}>
            {busy ? 'Guardando…' : 'Crear abonos'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
