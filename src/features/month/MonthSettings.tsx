import { useState } from 'react';
import { Link } from 'react-router';
import { Modal } from '../../components/Modal';
import { MoneyInput } from '../../components/MoneyInput';
import { useRepo } from '../../data/RepoContext';
import type { Month } from '../../domain';
import { amountText, eurSigned, monthSettingsPatch, ymLabel } from '../../domain';

interface Props {
  month: Month;
  movementCount: number;
  /** Resto actual del mes anterior; null si no hay mes anterior. */
  previousResto: number | null;
  /** El mes cambió (valores guardados, cerrado o reabierto). */
  onChange(month: Month): void;
  onDeleted(): void;
  onClose(): void;
}

type DeleteStep = 0 | 1 | 2;

/**
 * Ajustes del mes (⚙): base, ahorro y arrastre, recalcular arrastre, cerrar y borrar. Con el mes
 * cerrado, "PDF" abre la hoja imprimible.
 */
export function MonthSettings({
  month,
  movementCount,
  previousResto,
  onChange,
  onDeleted,
  onClose,
}: Props) {
  const repo = useRepo();
  const [base, setBase] = useState(() => amountText(month.base_income));
  const [savings, setSavings] = useState(() => amountText(month.savings));
  const [carry, setCarry] = useState(() => amountText(month.carry_over));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteStep, setDeleteStep] = useState<DeleteStep>(0);

  const label = ymLabel(month.ym);
  const readOnly = month.closed;
  const result = monthSettingsPatch(month, {
    base_income: base,
    savings,
    carry_over: carry,
  });

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo completar la acción.');
    } finally {
      setBusy(false);
    }
  }

  const save = () =>
    run(async () => {
      await repo.saveMonth(month.id, result.patch);
      onChange({ ...month, ...result.patch });
      onClose();
    });

  const setClosed = (closed: boolean) =>
    run(async () => {
      await repo.saveMonth(month.id, { closed });
      onChange({ ...month, closed });
    });

  const remove = () =>
    run(async () => {
      await repo.deleteMonth(month.id);
      onDeleted();
    });

  return (
    <Modal title={`Ajustes de ${label}`} onClose={onClose}>
      <form
        className="month-settings"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (result.changed && !readOnly) void save();
        }}
      >
        <fieldset className="month-settings__fields" disabled={busy}>
          <MoneyInput
            label="Base"
            value={base}
            onChange={setBase}
            error={result.errors.base_income}
            readOnly={readOnly}
          />
          <MoneyInput
            label="Ahorro"
            value={savings}
            onChange={setSavings}
            error={result.errors.savings}
            readOnly={readOnly}
          />
          <MoneyInput
            label="Arrastre"
            value={carry}
            onChange={setCarry}
            error={result.errors.carry_over}
            readOnly={readOnly}
          />
        </fieldset>

        {!readOnly && (
          <div className="month-settings__recalc">
            <button
              className="button"
              type="button"
              disabled={busy || previousResto === null}
              onClick={() => previousResto !== null && setCarry(amountText(previousResto))}
            >
              Recalcular arrastre
            </button>
            <span className="month-settings__hint">
              {previousResto === null
                ? 'No hay ningún mes anterior abierto.'
                : `El mes anterior termina ahora en ${eurSigned(previousResto)}.`}
            </span>
          </div>
        )}

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        {!readOnly && (
          <button
            className="button button--primary"
            type="submit"
            disabled={busy || !result.changed}
          >
            {busy ? 'Guardando…' : 'Guardar'}
          </button>
        )}

        <div className="month-settings__danger">
          {readOnly ? (
            <>
              <Link className="button month-settings__pdf" to={`/mes/${month.ym}/pdf`}>
                PDF
              </Link>
              <button
                className="button"
                type="button"
                disabled={busy}
                onClick={() => void setClosed(false)}
              >
                🔓 Reabrir mes
              </button>
            </>
          ) : (
            <button
              className="button"
              type="button"
              disabled={busy}
              onClick={() => void setClosed(true)}
            >
              🔒 Cerrar mes
            </button>
          )}
          <p className="month-settings__hint">
            Un mes cerrado queda en solo lectura. Se puede reabrir cuando quieras.
          </p>

          {deleteStep === 0 && (
            <button
              className="button button--danger-outline"
              type="button"
              disabled={busy}
              onClick={() => setDeleteStep(1)}
            >
              Borrar mes
            </button>
          )}
          {deleteStep === 1 && (
            <div className="mov-form__confirm" role="alert">
              <span>
                Se borrarán {label}, sus presupuestos y sus {movementCount} movimientos.
              </span>
              <button
                className="button button--danger"
                type="button"
                disabled={busy}
                onClick={() => setDeleteStep(2)}
              >
                Continuar
              </button>
              <button className="button" type="button" onClick={() => setDeleteStep(0)}>
                Cancelar
              </button>
            </div>
          )}
          {deleteStep === 2 && (
            <div className="mov-form__confirm" role="alert">
              <strong>Última confirmación: esto no se puede deshacer.</strong>
              <button
                className="button button--danger"
                type="button"
                disabled={busy}
                onClick={() => void remove()}
              >
                Borrar {label} definitivamente
              </button>
              <button className="button" type="button" onClick={() => setDeleteStep(0)}>
                Cancelar
              </button>
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
}
