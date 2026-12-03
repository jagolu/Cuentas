import { useId, useState } from 'react';
import { Checkbox } from '../../components/Checkbox';
import { Modal } from '../../components/Modal';
import { MoneyInput } from '../../components/MoneyInput';
import { Segmented } from '../../components/Segmented';
import { applyCategoryBudget } from '../../data/applyCategoryBudget';
import { useRepo } from '../../data/RepoContext';
import type { Category, CategoryFormValues, Group } from '../../domain';
import {
  categoryToForm,
  emptyCategoryForm,
  parseCategoryForm,
  poolSuggestions,
} from '../../domain';

interface Props {
  categories: Category[];
  /** Si viene, se edita; si no, se crea. */
  category?: Category;
  /** Cuántos recurrentes tiene (se borran con ella). */
  recurringCount: number;
  onDone(): void;
  onClose(): void;
}

const GROUPS = [
  { value: 'fijo', label: 'Fijos' },
  { value: 'opcional', label: 'Opcionales' },
] as const;

type DeleteState = 'idle' | 'confirm' | 'blocked';

/** Crear o editar una categoría (spec 03). */
export function CategoryForm({ categories, category, recurringCount, onDone, onClose }: Props) {
  const repo = useRepo();
  const ids = useId();
  const [values, setValues] = useState<CategoryFormValues>(() =>
    category ? categoryToForm(category) : emptyCategoryForm(categories),
  );
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteState, setDeleteState] = useState<DeleteState>('idle');

  const result = parseCategoryForm(values, categories, category?.id);
  const errors = attempted && !result.ok ? result.errors : {};
  const set = <K extends keyof CategoryFormValues>(key: K, v: CategoryFormValues[K]) =>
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
    void run(async () => {
      const id = await repo.saveCategory({ id: category?.id, ...value });
      // El presupuesto cambiado se aplica al mes actual y a los siguientes ya abiertos.
      if (value.budget !== (category?.budget ?? 0)) {
        await applyCategoryBudget(repo, { id, budget: value.budget, active: value.active });
      }
    });
  }

  async function remove() {
    if (!category) return;
    setBusy(true);
    setError(null);
    try {
      await repo.deleteCategory(category.id);
      onDone();
    } catch {
      // La FK de movimientos es `restrict`: si falla, casi siempre es porque tiene movimientos.
      setDeleteState('blocked');
      setBusy(false);
    }
  }

  const deactivate = () => {
    if (!category) return;
    const { id, ...rest } = category;
    void run(() => repo.saveCategory({ id, ...rest, active: false }));
  };

  return (
    <Modal title={category ? 'Editar categoría' : 'Nueva categoría'} onClose={onClose}>
      <form
        className="mov-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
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
              value={values.name}
              onChange={(e) => set('name', e.target.value)}
              aria-invalid={Boolean(errors.name) || undefined}
            />
            {errors.name && <span className="form-error">{errors.name}</span>}
          </div>

          <div className="field">
            <span className="field__label">Grupo</span>
            <Segmented<Group>
              label="Grupo"
              options={GROUPS}
              value={values.grp}
              onChange={(v) => set('grp', v)}
            />
          </div>

          <MoneyInput
            label="Presupuesto mensual"
            value={values.budget}
            onChange={(v) => set('budget', v)}
            error={errors.budget}
            hint="Si lo cambias, se aplica al mes actual y a los siguientes ya abiertos (no a los anteriores ni a los cerrados)."
          />

          <div className="field">
            <label className="field__label" htmlFor={`${ids}-pool`}>
              Bolsa compartida (opcional)
            </label>
            <input
              id={`${ids}-pool`}
              className="field__input"
              type="text"
              list={`${ids}-pools`}
              autoComplete="off"
              value={values.pool}
              onChange={(e) => set('pool', e.target.value)}
            />
            <datalist id={`${ids}-pools`}>
              {poolSuggestions(categories).map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
            <span className="month-settings__hint">
              Las categorías con la misma bolsa comparten presupuesto.
            </span>
          </div>

          <Checkbox
            label="Se paga desde otra cuenta"
            checked={values.external}
            onChange={(v) => set('external', v)}
          />
          <Checkbox
            label="Activa"
            hint="Las inactivas no salen en los meses nuevos."
            checked={values.active}
            onChange={(v) => set('active', v)}
          />

          <div className="field">
            <label className="field__label" htmlFor={`${ids}-sort`}>
              Orden
            </label>
            <input
              id={`${ids}-sort`}
              className="field__input"
              type="text"
              inputMode="numeric"
              value={values.sort}
              onChange={(e) => set('sort', e.target.value)}
              aria-invalid={Boolean(errors.sort) || undefined}
            />
            {errors.sort && <span className="form-error">{errors.sort}</span>}
          </div>
        </fieldset>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="mov-form__actions">
          <button className="button button--primary" type="submit" disabled={busy}>
            {busy ? 'Guardando…' : 'Guardar'}
          </button>
        </div>

        {category && (
          <div className="mov-form__extra">
            {deleteState === 'idle' && (
              <button
                className="button button--danger-outline"
                type="button"
                disabled={busy}
                onClick={() => setDeleteState('confirm')}
              >
                Borrar
              </button>
            )}
            {deleteState === 'confirm' && (
              <div className="mov-form__confirm" role="alert">
                <span>
                  ¿Borrar «{category.name}»
                  {recurringCount === 1
                    ? ' y su recurrente'
                    : recurringCount > 1
                      ? ` y sus ${recurringCount} recurrentes`
                      : ''}
                  ? No se puede deshacer.
                </span>
                <button
                  className="button button--danger"
                  type="button"
                  disabled={busy}
                  onClick={() => void remove()}
                >
                  Sí, borrar
                </button>
                <button
                  className="button"
                  type="button"
                  disabled={busy}
                  onClick={() => setDeleteState('idle')}
                >
                  Cancelar
                </button>
              </div>
            )}
            {deleteState === 'blocked' && (
              <div className="mov-form__confirm" role="alert">
                <span>
                  No se puede borrar porque tiene movimientos.
                  {category.active ? ' Puedes desactivarla para que no salga en meses nuevos.' : ''}
                </span>
                {category.active && (
                  <button className="button" type="button" disabled={busy} onClick={deactivate}>
                    Desactivar
                  </button>
                )}
                <button
                  className="button"
                  type="button"
                  disabled={busy}
                  onClick={() => setDeleteState('idle')}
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
