import { useId, useState } from 'react';
import { Modal } from '../../components/Modal';
import { MoneyInput } from '../../components/MoneyInput';
import { useRepo } from '../../data/RepoContext';
import { useOfferReplan } from '../atrasos/ReplanProvider';
import type { ChargeFormValues, Month, Movement } from '../../domain';
import { chargeFormFor, eur, monthDateRange, parseChargeForm } from '../../domain';

interface Props {
  movement: Movement;
  month: Month;
  onDone(): void;
  onClose(): void;
}

/** Mini formulario "Cobrado" (spec 04): importe real y fecha; pasa el previsto a cobrado. */
export function ChargeForm({ movement, month, onDone, onClose }: Props) {
  const repo = useRepo();
  const offerReplan = useOfferReplan();
  const ids = useId();
  const [values, setValues] = useState<ChargeFormValues>(() => chargeFormFor(movement, month.ym));
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const result = parseChargeForm(values, month.ym, movement.date);
  const errors = attempted && !result.ok ? result.errors : {};
  const { min, max } = monthDateRange(month.ym, movement.date);

  async function submit() {
    setAttempted(true);
    if (!result.ok) return;
    setBusy(true);
    setError(null);
    try {
      const { id, month_id, category_id, concept, recurring_id } = movement;
      await repo.saveMovement({
        id,
        month_id,
        category_id,
        concept,
        recurring_id,
        ...result.value,
        status: 'cobrado',
      });
      onDone();
      // Si es un abono que se pagó de menos, se ofrece replanificar.
      void offerReplan(id).catch(() => {});
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.');
      setBusy(false);
    }
  }

  return (
    <Modal title={`Cobrado: ${movement.concept}`} onClose={onClose}>
      <form
        className="mov-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <p className="placeholder">Previsto: {eur(movement.amount)}</p>
        <fieldset className="mov-form__fields" disabled={busy}>
          <MoneyInput
            label="Importe cobrado"
            value={values.amount}
            onChange={(amount) => setValues((v) => ({ ...v, amount }))}
            error={errors.amount}
            autoFocus
          />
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
              onChange={(e) => setValues((v) => ({ ...v, date: e.target.value }))}
              aria-invalid={Boolean(errors.date) || undefined}
            />
            {errors.date && <span className="form-error">{errors.date}</span>}
          </div>
        </fieldset>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="mov-form__actions">
          <button className="button button--primary" type="submit" disabled={busy}>
            {busy ? 'Guardando…' : 'Marcar como cobrado'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
