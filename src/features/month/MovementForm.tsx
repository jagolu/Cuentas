import { useEffect, useId, useRef, useState } from 'react';
import { Modal } from '../../components/Modal';
import { MoneyInput } from '../../components/MoneyInput';
import { Segmented } from '../../components/Segmented';
import { useRepo } from '../../data/RepoContext';
import type {
  Category,
  Month,
  Movement,
  MovementFormValues,
  MovementKind,
  MovementStatus,
} from '../../domain';
import {
  amountForKindChange,
  defaultMovementDate,
  emptyMovementForm,
  kindForAmountChange,
  monthDateRange,
  movementToForm,
  parseMovementForm,
} from '../../domain';
import { useOfferReplan } from '../atrasos/ReplanProvider';
import { readLastCategory, rememberLastCategory } from './lastCategory';

interface Props {
  month: Month;
  /** Categorías visibles del mes (activas + inactivas con datos). */
  categories: Category[];
  /** Si viene, se edita; si no, se crea. */
  movement?: Movement;
  /** Categoría preseleccionada ("+ Añadir aquí"). */
  presetCategoryId?: string;
  concepts: string[];
  checkpointId: string | null;
  /** Marca (id) o quita (null) el primer gasto imputado del mes. */
  onSetFirst(id: string | null): Promise<void>;
  /** Se guardó, borró o marcó algo: recargar y cerrar. */
  onDone(): void;
  onClose(): void;
}

const KINDS = [
  { value: 'gasto', label: 'Gasto' },
  { value: 'ingreso', label: 'Ingreso' },
] as const;

const STATUSES = [
  { value: 'cobrado', label: 'Cobrado' },
  { value: 'previsto', label: 'Previsto' },
  { value: 'interno', label: 'Interno' },
] as const;

function initialCategory(categories: Category[], preset?: string): string {
  const active = categories.filter((c) => c.active);
  const last = readLastCategory();
  if (preset) return preset;
  if (last && active.some((c) => c.id === last)) return last;
  return active[0]?.id ?? '';
}

/** Formulario de movimiento en un modal (spec 03). */
export function MovementForm({
  month,
  categories,
  movement,
  presetCategoryId,
  concepts,
  checkpointId,
  onSetFirst,
  onDone,
  onClose,
}: Props) {
  const repo = useRepo();
  const offerReplan = useOfferReplan();
  const ids = useId();
  const amountRef = useRef<HTMLInputElement>(null);
  const [values, setValues] = useState<MovementFormValues>(() =>
    movement
      ? movementToForm(movement)
      : emptyMovementForm(
          initialCategory(categories, presetCategoryId),
          defaultMovementDate(month.ym),
        ),
  );
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const editing = Boolean(movement);
  const readOnly = month.closed;

  // Foco en el importe al crear. Va en un efecto porque `showModal()` (efecto del Modal, que
  // corre antes que este) mueve el foco al primer elemento del diálogo.
  useEffect(() => {
    if (!editing) amountRef.current?.focus();
  }, [editing]);
  const result = parseMovementForm(values, month.ym);
  const errors = attempted && !result.ok ? result.errors : {};
  const { min, max } = monthDateRange(month.ym);
  const set = <K extends keyof MovementFormValues>(key: K, v: MovementFormValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: v }));

  // Nuevas: solo activas. Al editar se mantiene la del movimiento aunque esté inactiva.
  const options = categories.filter((c) => c.active || c.id === movement?.category_id);
  const groups = [
    { label: 'Fijos', items: options.filter((c) => c.grp === 'fijo') },
    { label: 'Opcionales', items: options.filter((c) => c.grp === 'opcional') },
  ];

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

  function handleSubmit() {
    setAttempted(true);
    if (!result.ok || readOnly) return;
    const value = result.value;
    void run(async () => {
      const id = await repo.saveMovement({
        id: movement?.id,
        month_id: month.id,
        recurring_id: movement?.recurring_id ?? null,
        ...value,
      });
      if (!editing) rememberLastCategory(value.category_id);
      // Si es un abono que se pagó de menos, se ofrece replanificar.
      void offerReplan(id).catch(() => {});
    });
  }

  function markCharged() {
    set('status', 'cobrado');
    amountRef.current?.focus();
    amountRef.current?.select();
  }

  const isCheckpoint = movement !== undefined && movement.id === checkpointId;
  const isFirst = movement !== undefined && movement.id === month.first_movement_id;

  return (
    <Modal title={editing ? 'Editar movimiento' : 'Nuevo movimiento'} onClose={onClose}>
      <form
        className="mov-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          handleSubmit();
        }}
      >
        <fieldset className="mov-form__fields" disabled={busy || readOnly}>
          <div className="mov-form__amount">
            <MoneyInput
              label="Importe"
              value={values.amount}
              onChange={(amount) =>
                setValues((prev) => ({
                  ...prev,
                  amount,
                  kind: kindForAmountChange(prev.amount, amount, prev.kind),
                }))
              }
              error={errors.amount}
              inputRef={amountRef}
            />
            <Segmented<MovementKind>
              label="Tipo"
              options={KINDS}
              value={values.kind}
              onChange={(kind) =>
                setValues((prev) => ({
                  ...prev,
                  kind,
                  amount: amountForKindChange(prev.amount, kind),
                }))
              }
            />
          </div>

          <div className="field">
            <label className="field__label" htmlFor={`${ids}-concept`}>
              Concepto
            </label>
            <input
              id={`${ids}-concept`}
              className="field__input"
              type="text"
              list={`${ids}-concepts`}
              autoComplete="off"
              value={values.concept}
              onChange={(e) => set('concept', e.target.value)}
              aria-invalid={Boolean(errors.concept) || undefined}
            />
            <datalist id={`${ids}-concepts`}>
              {concepts.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            {errors.concept && <span className="form-error">{errors.concept}</span>}
          </div>

          <div className="field">
            <label className="field__label" htmlFor={`${ids}-category`}>
              Categoría
            </label>
            <select
              id={`${ids}-category`}
              className="field__input"
              value={values.category_id}
              onChange={(e) => set('category_id', e.target.value)}
              aria-invalid={Boolean(errors.category_id) || undefined}
            >
              {!values.category_id && <option value="">Elige una categoría</option>}
              {groups.map(
                (g) =>
                  g.items.length > 0 && (
                    <optgroup key={g.label} label={g.label}>
                      {g.items.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                          {c.active ? '' : ' (inactiva)'}
                        </option>
                      ))}
                    </optgroup>
                  ),
              )}
            </select>
            {errors.category_id && <span className="form-error">{errors.category_id}</span>}
          </div>

          <div className="field">
            <label className="field__label" htmlFor={`${ids}-date`}>
              Fecha
            </label>
            <input
              id={`${ids}-date`}
              className="field__input"
              type="date"
              min={min}
              max={max}
              value={values.date}
              onChange={(e) => set('date', e.target.value)}
              aria-invalid={Boolean(errors.date) || undefined}
            />
            {errors.date && <span className="form-error">{errors.date}</span>}
          </div>

          <div className="field">
            <span className="field__label">Estado</span>
            <Segmented<MovementStatus>
              label="Estado"
              options={STATUSES}
              value={values.status}
              onChange={(v) => set('status', v)}
            />
            {values.status === 'interno' && (
              <span className="month-settings__hint">
                No pasa por el banco (ajustes, huchas internas). Cuenta como gastado.
              </span>
            )}
          </div>
        </fieldset>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {readOnly && <p className="placeholder">El mes está cerrado: solo lectura.</p>}

        {!readOnly && (
          <div className="mov-form__actions">
            {editing && movement?.status === 'previsto' && values.status === 'previsto' && (
              <button className="button" type="button" onClick={markCharged} disabled={busy}>
                Ya se ha cobrado
              </button>
            )}
            <button className="button button--primary" type="submit" disabled={busy}>
              {busy ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        )}

        {editing && movement && (
          <div className="mov-form__extra">
            {isCheckpoint ? (
              <p className="mov-form__flag">🚩 Es el último revisado en el banco.</p>
            ) : (
              <button
                className="button"
                type="button"
                disabled={busy}
                onClick={() => void run(() => repo.setCheckpoint(movement.id))}
              >
                🚩 Marcar como último revisado en el banco
              </button>
            )}
            {!readOnly && (
              <button
                className="button"
                type="button"
                disabled={busy}
                onClick={() => void run(() => onSetFirst(isFirst ? null : movement.id))}
              >
                {isFirst
                  ? 'Quitar marca de primer gasto del mes'
                  : 'Marcar como primer gasto del mes'}
              </button>
            )}
            {!readOnly &&
              (confirmDelete ? (
                <div className="mov-form__confirm" role="alert">
                  <span>¿Borrar «{movement.concept}»? No se puede deshacer.</span>
                  <button
                    className="button button--danger"
                    type="button"
                    disabled={busy}
                    onClick={() => void run(() => repo.deleteMovement(movement.id))}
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
              ) : (
                <button
                  className="button button--danger-outline"
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmDelete(true)}
                >
                  Borrar
                </button>
              ))}
          </div>
        )}
      </form>
    </Modal>
  );
}
