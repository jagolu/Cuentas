import { useId, useState } from 'react';
import { Modal } from '../../components/Modal';
import { useRepo } from '../../data/RepoContext';
import type { JarPayStatus, Movement } from '../../domain';
import {
  eur,
  jarPayDate,
  monthDateRange,
  movementAmountText,
  movementDateError,
  payJarGroup,
  sumBy,
} from '../../domain';

interface Props {
  /** Alias de la superhucha. */
  name: string;
  /** Sus huchas en el mes; solo se pagan las previstas. */
  movements: Movement[];
  ym: number;
  /** A qué estados se puede pasar (Banco: solo cobrado; Mes: interno o cobrado). */
  statuses: readonly JarPayStatus[];
  onDone(): void;
  onClose(): void;
}

const ACTION_LABEL: Record<JarPayStatus, string> = {
  cobrado: 'Marcar como cobrado',
  interno: 'Marcar como interno',
};

/** Pagar una superhucha desde la raíz: todas sus huchas previstas en un único pago. */
export function JarPayForm({ name, movements, ym, statuses, onDone, onClose }: Props) {
  const repo = useRepo();
  const ids = useId();
  const pending = movements.filter((m) => m.status === 'previsto');
  const [initialDate] = useState(() => jarPayDate(pending, ym));
  const [date, setDate] = useState(initialDate);
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dateError = attempted ? movementDateError(date, ym, initialDate) : null;
  const { min, max } = monthDateRange(ym, initialDate);

  async function pay(status: JarPayStatus) {
    setAttempted(true);
    if (movementDateError(date, ym, initialDate)) return;
    setBusy(true);
    setError(null);
    try {
      for (const m of payJarGroup(pending, status, date)) {
        const { id, month_id, category_id, concept, recurring_id, amount } = m;
        await repo.saveMovement({
          id,
          month_id,
          category_id,
          concept,
          recurring_id,
          amount,
          date: m.date,
          status: m.status,
        });
      }
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.');
      setBusy(false);
    }
  }

  return (
    <Modal title={`Pagar «${name}»`} onClose={onClose}>
      <div className="mov-form">
        <p className="jar-pay__total">
          {pending.length} {pending.length === 1 ? 'hucha prevista' : 'huchas previstas'} ·{' '}
          <strong>{eur(sumBy(pending, (m) => m.amount))}</strong> en un único pago
        </p>
        <ul className="jar-pay__list">
          {pending.map((m) => (
            <li key={m.id}>
              <span>{m.concept}</span>
              <span className="mov__amount">{movementAmountText(m.amount)}</span>
            </li>
          ))}
        </ul>
        <fieldset className="mov-form__fields" disabled={busy}>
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
              value={date}
              onChange={(e) => setDate(e.target.value)}
              aria-invalid={Boolean(dateError) || undefined}
            />
            {dateError && <span className="form-error">{dateError}</span>}
          </div>
        </fieldset>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="mov-form__actions jar-pay__actions">
          {statuses.map((s, i) => (
            <button
              key={s}
              className={`button${i === 0 ? ' button--primary' : ''}`}
              type="button"
              disabled={busy}
              onClick={() => void pay(s)}
            >
              {busy ? 'Guardando…' : ACTION_LABEL[s]}
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
