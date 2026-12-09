import { useState } from 'react';
import { Modal } from '../../components/Modal';
import { useRepo } from '../../data/RepoContext';
import type { Category, Movement } from '../../domain';
import { dayMonth, isJarMovement, validationCountText, validationList } from '../../domain';
import { AmountText, MovementMarkIcons, StatusDot } from './MovementEntries';
import type { MovementMarksInfo } from './MovementEntries';

interface Props {
  movements: Movement[];
  categories: Category[];
  marks: MovementMarksInfo;
  /** Mes cerrado: se ve la lista, pero no se valida. */
  readOnly: boolean;
  /** `changed`: se ha validado algo y hay que recargar el mes. */
  onClose(changed: boolean): void;
}

/**
 * «Validar»: los pagos del mes sin validar, del más antiguo al más reciente, para repasarlos con
 * el extracto del banco. El ✓ marca el pago como validado y lo quita de la lista. No se editan ni
 * se borran pagos desde aquí.
 */
export function ValidateModal({ movements, categories, marks, readOnly, onClose }: Props) {
  const repo = useRepo();
  /** Validados en esta sesión del modal, el último al final (para «Deshacer»). */
  const [done, setDone] = useState<string[]>([]);
  /** Guardándose ahora mismo. */
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const hidden = new Set(done);
  const items = validationList(
    movements.filter((m) => !hidden.has(m.id)),
    categories,
  );
  const last = done.length > 0 ? movements.find((m) => m.id === done.at(-1)) : undefined;

  async function mark(id: string, validated: boolean) {
    setError(null);
    setSaving((s) => new Set(s).add(id));
    // Al momento: sale (o vuelve) de la lista; si falla, se deshace.
    setDone((d) => (validated ? [...d, id] : d.filter((x) => x !== id)));
    try {
      await repo.setValidated([id], validated);
    } catch (e) {
      setDone((d) => (validated ? d.filter((x) => x !== id) : [...d, id]));
      setError(e instanceof Error ? e.message : 'No se pudo guardar. Comprueba la conexión.');
    } finally {
      setSaving((s) => {
        const next = new Set(s);
        next.delete(id);
        return next;
      });
    }
  }

  return (
    <Modal title="Validar pagos" onClose={() => onClose(done.length > 0)}>
      <p className="validate__hint">
        Compáralos con el extracto del banco.{' '}
        {readOnly ? 'El mes está cerrado: solo lectura.' : 'Con ✓ el pago sale de la lista.'}
      </p>
      <p className="validate__count" role="status">
        {validationCountText(items.length)}
      </p>
      {items.length > 0 && (
        <ul className="validate__list">
          {items.map(({ movement: m, categoryName }) => (
            <li
              key={m.id}
              className={`validate__row${isJarMovement(m, marks.recurring) ? ' mov--hucha' : ''}`}
            >
              <StatusDot status={m.status} />
              <span className="validate__text">
                <span className="mov__concept">
                  <MovementMarkIcons movement={m} marks={marks} />
                  {m.concept || '(sin concepto)'}
                </span>
                <span className="validate__meta">
                  {dayMonth(m.date)}
                  {categoryName && ` · ${categoryName}`}
                </span>
              </span>
              <AmountText amount={m.amount} />
              {!readOnly && (
                <button
                  className="validate__check"
                  type="button"
                  disabled={saving.has(m.id)}
                  aria-label={`Validar ${m.concept}`}
                  onClick={() => void mark(m.id, true)}
                >
                  ✓
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {last && (
        <p className="validate__undo">
          <span>«{last.concept}» validado.</span>
          <button
            className="button"
            type="button"
            disabled={saving.has(last.id)}
            onClick={() => void mark(last.id, false)}
          >
            Deshacer
          </button>
        </p>
      )}
    </Modal>
  );
}
