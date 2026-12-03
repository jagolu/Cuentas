import { useEffect, useState } from 'react';
import { Modal } from '../../components/Modal';
import { useRepo } from '../../data/RepoContext';
import type { Movement } from '../../domain';
import { MovementLine } from './MovementLine';

interface Props {
  checkpointId: string | null;
  /** "diciembre 2026 · Inútiles" de un movimiento. */
  describe(m: Movement): string;
  onDone(): void;
  onClose(): void;
}

const RECENT = 30;

/** "Cambiar marcador": los últimos 30 cobrados para elegir el nuevo 🚩 (spec 04). */
export function CheckpointPicker({ checkpointId, describe, onDone, onClose }: Props) {
  const repo = useRepo();
  const [recent, setRecent] = useState<Movement[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    repo
      .listCleared({ limit: RECENT })
      .then((rows) => {
        if (!cancelled) setRecent(rows);
      })
      .catch(() => {
        if (!cancelled) setError('No se pudieron cargar los movimientos.');
      });
    return () => {
      cancelled = true;
    };
  }, [repo]);

  async function choose(id: string | null) {
    setBusy(true);
    setError(null);
    try {
      await repo.setCheckpoint(id);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cambiar el marcador.');
      setBusy(false);
    }
  }

  return (
    <Modal title="Cambiar marcador" onClose={onClose}>
      <p className="placeholder">Elige el último movimiento que has revisado en el banco.</p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!recent && !error && (
        <p className="placeholder" role="status">
          Cargando…
        </p>
      )}
      {recent && recent.length === 0 && (
        <p className="placeholder">Aún no hay movimientos cobrados.</p>
      )}
      {recent && recent.length > 0 && (
        <ul className="mov-list bank-picker">
          {recent.map((m) => (
            <li key={m.id}>
              <button
                className="bank-picker__option"
                type="button"
                disabled={busy}
                aria-pressed={m.id === checkpointId}
                onClick={() => void choose(m.id)}
              >
                <MovementLine movement={m} detail={describe(m)} flag={m.id === checkpointId} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {checkpointId && (
        <div className="mov-form__extra">
          <button
            className="button button--danger-outline"
            type="button"
            disabled={busy}
            onClick={() => void choose(null)}
          >
            Quitar marcador
          </button>
        </div>
      )}
    </Modal>
  );
}
