import { useState } from 'react';
import { Modal } from '../../components/Modal';
import { useRepo } from '../../data/RepoContext';
import type { Debt, DebtPayment, JarLinkFormValues, Month, Recurring } from '../../domain';
import { jarOptions, parseJarLinkForm, ymToMonthInput } from '../../domain';
import { JarFields, JarPlanPreview, useJarPlan } from './JarFields';

interface Props {
  debt: Debt;
  debts: Debt[];
  recurring: Recurring[];
  /** Todos los abonos. */
  payments: DebtPayment[];
  months: Month[];
  /** Mes natural actual: "Primera cuota que cuenta" por defecto. */
  ym: number;
  onDone(): void;
  onClose(): void;
}

/** "Pagar con una hucha" desde el detalle de una deuda "debo" (spec 07 §9.1). */
export function JarLinkForm({
  debt,
  debts,
  recurring,
  payments,
  months,
  ym,
  onDone,
  onClose,
}: Props) {
  const repo = useRepo();
  const options = jarOptions(recurring, debts, debt.id);
  const [values, setValues] = useState<JarLinkFormValues>(() => ({
    recurring_id: options.length === 1 ? options[0]!.id : '',
    first_ym: ymToMonthInput(ym),
  }));
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const result = parseJarLinkForm(values);
  const errors = attempted && !result.ok ? result.errors : {};
  const plan = useJarPlan(values, options, debt, payments, months);

  async function submit() {
    setAttempted(true);
    if (!result.ok) return;
    setBusy(true);
    setError(null);
    try {
      await repo.linkDebtJar(debt.id, result.value.recurringId, result.value.firstYm);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.');
      setBusy(false);
    }
  }

  return (
    <Modal title={`Pagar con una hucha: ${debt.name}`} onClose={onClose}>
      <form
        className="mov-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <p className="month-settings__hint">
          Cada cuota de la hucha cuenta como un abono. Los abonos pendientes se sustituyen y la
          deuda deja de tener categoría en el Mes.
        </p>
        <fieldset className="mov-form__fields" disabled={busy}>
          <JarFields values={values} onChange={setValues} errors={errors} options={options} />
        </fieldset>
        {plan && <JarPlanPreview plan={plan} payments={payments} />}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="mov-form__actions">
          <button
            className="button button--primary"
            type="submit"
            disabled={busy || options.length === 0}
          >
            {busy ? 'Guardando…' : 'Pagar con la hucha'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
