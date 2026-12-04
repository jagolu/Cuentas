import { useState } from 'react';
import { Modal } from '../../components/Modal';
import { MoneyInput } from '../../components/MoneyInput';
import { markPaymentPaid } from '../../data/debtActions';
import { useRepo } from '../../data/RepoContext';
import type { Debt, DebtPayment, Movement } from '../../domain';
import { amountText, eur, parsePaidAmount, ymLabel } from '../../domain';

interface Props {
  debt: Debt;
  payment: DebtPayment;
  /** Previsto enlazado: pasa a cobrado con el importe real. */
  linked?: Movement;
  onDone(): void;
  /** Pagó de menos: hay que abrir Replanificar con `paid`. */
  onShort(paid: number): void;
  onClose(): void;
}

/** "Pagado": importe real (por defecto, el planificado). */
export function PaidForm({ debt, payment, linked, onDone, onShort, onClose }: Props) {
  const repo = useRepo();
  const [text, setText] = useState(() => amountText(payment.amount));
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const result = parsePaidAmount(text);
  const fieldError = attempted && !result.ok ? result.error : undefined;

  async function submit() {
    setAttempted(true);
    if (!result.ok) return;
    setBusy(true);
    setError(null);
    try {
      const out = await markPaymentPaid(repo, debt, payment, result.value, linked);
      if (out === 'replan') onShort(result.value);
      else onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.');
      setBusy(false);
    }
  }

  return (
    <Modal title={`Pagado: ${debt.name}`} onClose={onClose}>
      <form
        className="mov-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <p className="placeholder">
          Planificado: {eur(payment.amount)} ({ymLabel(payment.ym)})
        </p>
        <fieldset className="mov-form__fields" disabled={busy}>
          <MoneyInput
            label="Importe pagado"
            value={text}
            onChange={setText}
            error={fieldError}
            hint={
              linked
                ? 'Su previsto del Mes pasa a cobrado con este importe.'
                : 'Si es menos, podrás replanificar lo que falta.'
            }
            autoFocus
          />
        </fieldset>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="mov-form__actions">
          <button className="button button--primary" type="submit" disabled={busy}>
            {busy ? 'Guardando…' : 'Marcar como pagado'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
