import { useState } from 'react';
import { MoneyInput } from '../../components/MoneyInput';
import { useRepo } from '../../data/RepoContext';
import type { BudgetValues } from '../../domain';
import { amountText, budgetPatch } from '../../domain';

interface Props {
  monthId: string;
  categoryId: string;
  values: BudgetValues;
  /** Mes cerrado: solo lectura. */
  readOnly: boolean;
  /** Dónde se cambia el original. */
  originalHint: string;
  onSaved(): void;
}

/**
 * Campo "Presupuesto previsto" (`prevision`) de la categoría en este mes. El "Original" se
 * muestra pero no se edita aquí: sale del presupuesto mensual de Ajustes.
 */
export function BudgetEditor({
  monthId,
  categoryId,
  values,
  readOnly,
  originalHint,
  onSaved,
}: Props) {
  const repo = useRepo();
  const [prevision, setPrevision] = useState(() => amountText(values.prevision));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const result = budgetPatch(values, { prevision });

  async function handleSave() {
    if (!result.changed) return;
    setBusy(true);
    setError(null);
    try {
      await repo.saveBudget(monthId, categoryId, result.patch);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="budget-editor"
      onSubmit={(e) => {
        e.preventDefault();
        void handleSave();
      }}
    >
      <div className="budget-editor__fields">
        <MoneyInput
          label="Presupuesto previsto"
          value={prevision}
          onChange={setPrevision}
          error={result.errors.prevision}
          readOnly={readOnly}
          disabled={busy}
        />
        <MoneyInput
          label="Original"
          value={amountText(values.original)}
          onChange={() => undefined}
          readOnly
          hint={originalHint}
        />
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!readOnly && (
        <button className="button" type="submit" disabled={busy || !result.changed}>
          {busy ? 'Guardando…' : 'Guardar presupuesto'}
        </button>
      )}
    </form>
  );
}
