import { useEffect, useState } from 'react';
import { Navigate } from 'react-router';
import { useRepo } from '../../data/RepoContext';
import { defaultYm, ymFromDate } from '../../domain';
import { readLastViewedMonth } from './lastViewedMonth';

/** `/mes`: lleva al último mes visto o, si aún no se ha visto ninguno, al abierto más tardío. */
export function DefaultMonthPage() {
  const repo = useRepo();
  const [ym, setYm] = useState(readLastViewedMonth);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (ym !== null) return;
    let cancelled = false;
    repo
      .listMonths()
      .then((months) => {
        if (!cancelled) setYm(defaultYm(months, ymFromDate()));
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [repo, ym, attempt]);

  if (ym !== null) return <Navigate to={`/mes/${ym}`} replace />;
  if (failed) {
    return (
      <div className="card">
        <p className="form-error" role="alert">
          No se pudieron cargar los meses. Comprueba la conexión.
        </p>
        <button
          className="button"
          type="button"
          onClick={() => {
            setFailed(false);
            setAttempt((n) => n + 1);
          }}
        >
          Reintentar
        </button>
      </div>
    );
  }
  return (
    <p className="placeholder" role="status">
      Cargando…
    </p>
  );
}
