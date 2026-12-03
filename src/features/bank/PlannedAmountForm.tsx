import { useEffect, useRef, useState } from 'react';
import { Modal } from '../../components/Modal';
import { MoneyInput } from '../../components/MoneyInput';
import { useRepo } from '../../data/RepoContext';
import type { Movement } from '../../domain';
import { amountText, parsePlannedAmount } from '../../domain';

interface Props {
  movement: Movement;
  onDone(): void;
  onClose(): void;
}

/** Cambiar el importe de un previsto sin cobrarlo: sigue en naranja (`previsto`). */
export function PlannedAmountForm({ movement, onDone, onClose }: Props) {
  const repo = useRepo();
  const [amount, setAmount] = useState(() => amountText(movement.amount));
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amountRef = useRef<HTMLInputElement>(null);

  // En un efecto porque `showModal()` (efecto del Modal, que corre antes) mueve el foco.
  useEffect(() => {
    amountRef.current?.focus();
    amountRef.current?.select();
  }, []);

  const result = parsePlannedAmount(amount, movement.amount);
  const fieldError = attempted && !result.ok ? result.error : undefined;

  async function submit() {
    setAttempted(true);
    if (!result.ok) return;
    if (!result.changed) {
      onClose();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { id, month_id, category_id, concept, recurring_id, date } = movement;
      await repo.saveMovement({
        id,
        month_id,
        category_id,
        concept,
        recurring_id,
        date,
        amount: result.value,
        status: 'previsto',
      });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.');
      setBusy(false);
    }
  }

  return (
    <Modal title={`Importe previsto: ${movement.concept}`} onClose={onClose}>
      <form
        className="mov-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <fieldset className="mov-form__fields" disabled={busy}>
          <MoneyInput
            label="Importe previsto"
            value={amount}
            onChange={setAmount}
            error={fieldError}
            hint="Sigue como previsto (sin cobrar). Negativo = ingreso."
            inputRef={amountRef}
          />
        </fieldset>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="mov-form__actions">
          <button className="button button--primary" type="submit" disabled={busy}>
            {busy ? 'Guardando…' : 'Guardar importe'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
