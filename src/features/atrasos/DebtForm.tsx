import { useId, useState } from 'react';
import { Checkbox } from '../../components/Checkbox';
import { Modal } from '../../components/Modal';
import { MoneyInput } from '../../components/MoneyInput';
import { Segmented } from '../../components/Segmented';
import { createDebt } from '../../data/debtActions';
import { useRepo } from '../../data/RepoContext';
import type { Category, Debt, DebtDirection, DebtFormValues } from '../../domain';
import { debtToForm, emptyDebtForm, eur, parseDebtForm } from '../../domain';
import { PlanFields } from './fields';

interface Props {
  debts: Debt[];
  /** Categorías permanentes (activas, y la de la deuda aunque esté inactiva). */
  categories: Category[];
  /** Mes natural actual. */
  ym: number;
  /** Si viene, se edita; si no, se crea. */
  debt?: Debt;
  /** Recibe el id de la deuda guardada. */
  onDone(id: string): void;
  onClose(): void;
}

const DIRECTIONS = [
  { value: 'me_deben', label: 'Me deben' },
  { value: 'debo', label: 'Debo' },
] as const;

/** Nueva deuda (con "Planificar cuotas" opcional) o editar una existente. */
export function DebtForm({ debts, categories, ym, debt, onDone, onClose }: Props) {
  const repo = useRepo();
  const ids = useId();
  const [values, setValues] = useState<DebtFormValues>(() =>
    debt ? debtToForm(debt, ym) : emptyDebtForm(ym),
  );
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const result = parseDebtForm(values, debts, debt?.id);
  const errors = attempted && !result.ok ? result.errors : {};
  const set = <K extends keyof DebtFormValues>(key: K, v: DebtFormValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: v }));
  const options = categories.filter((c) => c.active || c.id === debt?.category_id);

  async function submit() {
    setAttempted(true);
    if (!result.ok) return;
    const { debt: fields, plan } = result.value;
    setBusy(true);
    setError(null);
    try {
      const id = debt
        ? await repo.saveDebt({ ...debt, ...fields })
        : (await createDebt(repo, fields, plan)).id;
      onDone(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.');
      setBusy(false);
    }
  }

  return (
    <Modal title={debt ? `Editar: ${debt.name}` : 'Nueva deuda'} onClose={onClose}>
      <form
        className="mov-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <fieldset className="mov-form__fields" disabled={busy}>
          <div className="field">
            <label className="field__label" htmlFor={`${ids}-name`}>
              Nombre
            </label>
            <input
              id={`${ids}-name`}
              className="field__input"
              type="text"
              autoComplete="off"
              placeholder="Carlos"
              value={values.name}
              onChange={(e) => set('name', e.target.value)}
              aria-invalid={Boolean(errors.name) || undefined}
              autoFocus={!debt}
            />
            {errors.name && <span className="form-error">{errors.name}</span>}
          </div>

          <div className="field">
            <span className="field__label">Sentido</span>
            <Segmented<DebtDirection>
              label="Sentido"
              options={DIRECTIONS}
              value={values.direction}
              onChange={(v) => set('direction', v)}
            />
          </div>

          <MoneyInput
            label="Total"
            value={values.total}
            onChange={(v) => set('total', v)}
            error={errors.total}
          />

          <div className="field">
            <label className="field__label" htmlFor={`${ids}-category`}>
              Categoría en el Mes
            </label>
            <select
              id={`${ids}-category`}
              className="field__input"
              value={values.category_id}
              onChange={(e) => set('category_id', e.target.value)}
            >
              <option value="">Ninguna (sus abonos no entran en el Mes)</option>
              {options.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.active ? '' : ' (inactiva)'}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label className="field__label" htmlFor={`${ids}-note`}>
              Nota (opcional)
            </label>
            <input
              id={`${ids}-note`}
              className="field__input"
              type="text"
              autoComplete="off"
              value={values.note}
              onChange={(e) => set('note', e.target.value)}
            />
          </div>

          {!debt && (
            <>
              <Checkbox
                label="Planificar cuotas"
                hint="Crea abonos pendientes en meses seguidos hasta llegar al total."
                checked={values.plan}
                onChange={(v) => set('plan', v)}
              />
              {values.plan && (
                <>
                  <PlanFields
                    values={values}
                    onChange={(v) => setValues((prev) => ({ ...prev, ...v }))}
                    errors={errors}
                  />
                  {result.ok && result.value.plan.length > 0 && (
                    <p className="month-settings__hint">
                      {result.value.plan.length} abonos; el último de{' '}
                      {eur(result.value.plan.at(-1)!.amount)}.
                    </p>
                  )}
                </>
              )}
            </>
          )}
        </fieldset>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="mov-form__actions">
          <button className="button button--primary" type="submit" disabled={busy}>
            {busy ? 'Guardando…' : debt ? 'Guardar' : 'Crear deuda'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
