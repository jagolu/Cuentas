import { useId, useState } from 'react';
import { Modal } from '../../components/Modal';
import { MoneyInput } from '../../components/MoneyInput';
import { Segmented } from '../../components/Segmented';
import { saveMonthCategory } from '../../data/monthCategory';
import { useRepo } from '../../data/RepoContext';
import type { Category, Group, MonthCategoryFormValues } from '../../domain';
import { emptyMonthCategoryForm, monthCategoryToForm, parseMonthCategoryForm } from '../../domain';

interface Props {
  monthId: string;
  /** Las que se ven en el mes (para no repetir nombre y ponerla al final). */
  categories: Category[];
  /** Si viene, se edita; si no, se crea. */
  category?: Category;
  /** Grupo con el que nace una categoría nueva (por defecto, Opcionales). */
  defaultGroup?: Group;
  /** Cuántos movimientos tiene en el mes: con alguno no se puede borrar. */
  movementCount: number;
  onDone(): void;
  onClose(): void;
}

const GROUPS = [
  { value: 'fijo', label: 'Fijos' },
  { value: 'opcional', label: 'Opcionales' },
] as const;

/** Crear o editar una categoría solo para este mes (p. ej. «Viaje», 150 €). */
export function MonthCategoryForm({
  monthId,
  categories,
  category,
  defaultGroup,
  movementCount,
  onDone,
  onClose,
}: Props) {
  const repo = useRepo();
  const ids = useId();
  const [values, setValues] = useState<MonthCategoryFormValues>(() =>
    category ? monthCategoryToForm(category) : emptyMonthCategoryForm(defaultGroup),
  );
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const result = parseMonthCategoryForm(values, categories, category?.id);
  const errors = attempted && !result.ok ? result.errors : {};
  const set = <K extends keyof MonthCategoryFormValues>(key: K, v: MonthCategoryFormValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: v }));

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo completar la acción.');
      setBusy(false);
    }
  }

  function submit() {
    setAttempted(true);
    if (!result.ok) return;
    const value = result.value;
    void run(() => saveMonthCategory(repo, monthId, value, categories, category));
  }

  return (
    <Modal
      title={category ? 'Editar categoría del mes' : 'Nueva categoría del mes'}
      onClose={onClose}
    >
      <form
        className="mov-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <p className="month-settings__hint">
          Solo existe en este mes: no se copia a los meses siguientes ni sale en Ajustes.
        </p>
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
              placeholder="Viaje"
              value={values.name}
              onChange={(e) => set('name', e.target.value)}
              aria-invalid={Boolean(errors.name) || undefined}
              autoFocus={!category}
            />
            {errors.name && <span className="form-error">{errors.name}</span>}
          </div>

          <MoneyInput
            label="Presupuesto"
            value={values.budget}
            onChange={(v) => set('budget', v)}
            error={errors.budget}
            hint={
              category
                ? 'Si lo cambias, el original y el previsto pasan a este importe.'
                : 'Lo que calculas gastar en total, aunque sean varios gastos.'
            }
          />

          <div className="field">
            <span className="field__label">Grupo</span>
            <Segmented<Group>
              label="Grupo"
              options={GROUPS}
              value={values.grp}
              onChange={(v) => set('grp', v)}
            />
          </div>
        </fieldset>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="mov-form__actions">
          <button className="button button--primary" type="submit" disabled={busy}>
            {busy ? 'Guardando…' : category ? 'Guardar' : 'Crear categoría'}
          </button>
        </div>

        {category && (
          <div className="mov-form__extra">
            {movementCount > 0 ? (
              <p className="month-settings__hint">
                Para borrarla, primero borra sus {movementCount}{' '}
                {movementCount === 1 ? 'movimiento' : 'movimientos'}.
              </p>
            ) : !confirmDelete ? (
              <button
                className="button button--danger-outline"
                type="button"
                disabled={busy}
                onClick={() => setConfirmDelete(true)}
              >
                Borrar
              </button>
            ) : (
              <div className="mov-form__confirm" role="alert">
                <span>¿Borrar «{category.name}»? No se puede deshacer.</span>
                <button
                  className="button button--danger"
                  type="button"
                  disabled={busy}
                  onClick={() => void run(() => repo.deleteCategory(category.id))}
                >
                  Sí, borrar
                </button>
                <button
                  className="button"
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>
        )}
      </form>
    </Modal>
  );
}
