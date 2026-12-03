import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useRepo } from '../../data/RepoContext';
import type { HistoryRow } from '../../domain';
import { eur, historyRows, pctText } from '../../domain';

/** Histórico (spec 03): todos los meses, del más reciente al más antiguo, en una sola carga. */
export function HistoryPage() {
  const repo = useRepo();
  const [rows, setRows] = useState<HistoryRow[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([repo.history(), repo.getSettings()])
      .then(([entries, settings]) => {
        if (!cancelled) setRows(historyRows(entries, settings.savings_default));
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [repo]);

  return (
    <section className="history">
      <h1>Histórico</h1>
      {error && (
        <p className="form-error" role="alert">
          No se pudo cargar el histórico. Comprueba la conexión.
        </p>
      )}
      {!rows && !error && (
        <p className="placeholder" role="status">
          Cargando…
        </p>
      )}
      {rows && rows.length === 0 && <p className="placeholder">Aún no hay meses abiertos.</p>}
      {rows && rows.length > 0 && (
        <ul className="history__list">
          {rows.map((r) => (
            <li key={r.ym}>
              <Link className="card history-row" to={r.href}>
                <span className="history-row__head">
                  <span className="history-row__month">
                    {r.label}
                    {r.closed && <span className="chip chip--muted">cerrado</span>}
                  </span>
                  <span className={`history-row__resto tone--${r.restoTone}`}>
                    <span className="visually-hidden">Resto </span>
                    {eur(r.resto)}
                  </span>
                </span>
                <span className="history-row__groups">
                  {r.groups.map((g) => (
                    <span className="history-row__group" key={g.label}>
                      <span className="history-row__label">{g.label}</span>
                      <span className={`history-row__real tone--${g.tone}`}>{eur(g.real)}</span>
                      <span className="history-row__pct">{pctText(g.pct)}</span>
                    </span>
                  ))}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
