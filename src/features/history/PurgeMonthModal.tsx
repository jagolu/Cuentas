import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Modal } from '../../components/Modal';
import { useRepo } from '../../data/RepoContext';
import type { HistoryRow } from '../../domain';
import { purgeError } from '../../domain';

interface Props {
  row: Pick<HistoryRow, 'id' | 'ym' | 'label'>;
  onClose(): void;
  onDone(): void;
}

type Step = 'checking' | 'blocked' | 'first' | 'second';

/** Borrar los datos de un mes cerrado (spec 08), con dos confirmaciones. */
export function PurgeMonthModal({ row, onClose, onDone }: Props) {
  const repo = useRepo();
  const [step, setStep] = useState<Step>('checking');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const month = await repo.getMonth(row.ym);
      if (!month) return 'Este mes no existe.';
      return purgeError(month, (await repo.monthData(month)).movements);
    })()
      .catch(() => 'No se pudo comprobar el mes. Comprueba la conexión.')
      .then((message) => {
        if (cancelled) return;
        setError(message);
        setStep(message ? 'blocked' : 'first');
      });
    return () => {
      cancelled = true;
    };
  }, [repo, row.ym]);

  async function purge() {
    setBusy(true);
    setError(null);
    try {
      await repo.purgeMonth(row.id);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron borrar los datos.');
      setBusy(false);
    }
  }

  return (
    <Modal title={`Borrar los datos de ${row.label}`} onClose={busy ? () => undefined : onClose}>
      <div className="purge">
        {step === 'checking' && (
          <p className="placeholder" role="status">
            Comprobando…
          </p>
        )}
        {step === 'first' && (
          <>
            <p>
              ¿Seguro que quieres borrar los pagos y presupuestos de {row.label}? Se conservan el
              resumen de Histórico, el saldo de las huchas y lo que usan Banco y Atrasos.
            </p>
            <p>Guarda antes el PDF: después ya no se podrá generar.</p>
            <Link className="button month-settings__pdf" to={`/mes/${row.ym}/pdf`}>
              Ver el PDF
            </Link>
          </>
        )}
        {step === 'second' && (
          <p role="alert">
            <strong>¿Seguro del todo? Esto no se puede deshacer</strong> y {row.label} no se podrá
            volver a abrir.
          </p>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="purge__actions">
          <button className="button" type="button" disabled={busy} onClick={onClose}>
            {step === 'blocked' ? 'Cerrar' : 'Cancelar'}
          </button>
          {step === 'first' && (
            <button
              className="button button--danger-outline"
              type="button"
              onClick={() => setStep('second')}
            >
              Continuar
            </button>
          )}
          {step === 'second' && (
            <button
              className="button button--danger"
              type="button"
              disabled={busy}
              onClick={() => void purge()}
            >
              {busy ? 'Borrando…' : 'Borrar definitivamente'}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
