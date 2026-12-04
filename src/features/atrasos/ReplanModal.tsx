import { useState } from 'react';
import { Modal } from '../../components/Modal';
import { useRepo } from '../../data/RepoContext';
import type { Debt, DebtPayment, ReplanMode } from '../../domain';
import { applyReplan, eur, laterPendingCount, r2, replan, ymLabel } from '../../domain';

interface Props {
  debt: Debt;
  payment: DebtPayment;
  /** Todos los abonos (para calcular y enseñar cómo quedan). */
  payments: DebtPayment[];
  /** Lo que pagó de verdad (`pagadoReal`). */
  paid: number;
  onDone(): void;
  /**
   * Si viene, cerrar sin elegir cancela (no se ha guardado nada todavía). Si no, cerrar deja el
   * abono pagado sin planificar la diferencia (el movimiento ya se guardó).
   */
  onCancel?(): void;
}

const STATUS_LABEL: Record<DebtPayment['status'], string> = {
  pendiente: 'pendiente',
  pagado: 'pagado',
  perdonado: 'perdonado',
};

/**
 * Replanificar (spec 07 §6): ha pagado menos de lo planificado. Se elige dónde va lo que falta.
 * Cerrar sin elegir deja el abono pagado con lo que pagó y la diferencia sin planificar.
 */
export function ReplanModal({ debt, payment, payments, paid, onDone, onCancel }: Props) {
  const repo = useRepo();
  const [mode, setMode] = useState<ReplanMode>('extra');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const left = r2(payment.amount - paid);
  const n = laterPendingCount(payments, payment.id);
  const after = applyReplan(payments, replan(payments, payment.id, paid, mode)).filter(
    (p) => p.debt_id === debt.id,
  );

  const options: { value: ReplanMode; label: string }[] = [
    { value: 'extra', label: 'Mes extra al final' },
    ...(n > 0
      ? [
          {
            value: 'spread' as const,
            label: `Repartir en ${n === 1 ? 'el mes restante' : `los ${n} meses restantes`}`,
          },
        ]
      : []),
    { value: 'forgive', label: 'Perdonar' },
  ];

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.');
      setBusy(false);
    }
  }

  const leaveUnplanned = () =>
    run(() => repo.saveDebtPayment({ ...payment, status: 'pagado', amount: paid }));

  return (
    <Modal
      title={`Replanificar: ${debt.name}`}
      onClose={() => {
        if (busy) return;
        if (onCancel) onCancel();
        else void leaveUnplanned();
      }}
    >
      <div className="mov-form">
        <p>
          Ha pagado <strong>{eur(paid)}</strong> de {eur(payment.amount)} ({ymLabel(payment.ym)}).
          Quedan <strong>{eur(left)}</strong>:
        </p>
        <fieldset className="mov-form__fields" disabled={busy}>
          <legend className="visually-hidden">Qué hacer con lo que falta</legend>
          {options.map((o) => (
            <label className="check" key={o.value}>
              <input
                type="radio"
                name="replan-mode"
                value={o.value}
                checked={mode === o.value}
                onChange={() => setMode(o.value)}
              />
              <span>{o.label}</span>
            </label>
          ))}
        </fieldset>

        <h3 className="field__label">Así quedan los abonos</h3>
        <ul className="jar-pay__list">
          {after.map((p, i) => (
            <li key={p.id ?? `nuevo-${i}`}>
              <span>
                {ymLabel(p.ym)} · {STATUS_LABEL[p.status]}
                {p.id === null && ' (nuevo)'}
              </span>
              <span className="mov__amount">{eur(p.amount)}</span>
            </li>
          ))}
        </ul>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="mov-form__actions jar-pay__actions">
          <button
            className="button button--primary"
            type="button"
            disabled={busy}
            onClick={() => void run(() => repo.replanDebtPayment(payment.id, paid, mode))}
          >
            {busy ? 'Guardando…' : 'Replanificar'}
          </button>
          <button
            className="button"
            type="button"
            disabled={busy}
            onClick={() => void leaveUnplanned()}
          >
            Dejar sin planificar
          </button>
        </div>
      </div>
    </Modal>
  );
}
