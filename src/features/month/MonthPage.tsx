import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { useRepo } from '../../data/RepoContext';
import type { Month } from '../../domain';
import { parseYm, ymAdd, ymFromDate, ymLabel } from '../../domain';
import { MonthPreviewCard } from './MonthPreviewCard';
import { OpenMonthView } from './OpenMonthView';

/** Pantalla Mes (`/mes/:ym`): cabecera con navegación y el mes abierto o su vista previa. */
export function MonthPage() {
  const ym = parseYm(useParams().ym);
  if (ym === null) return <Navigate to={`/mes/${ymFromDate()}`} replace />;

  return (
    <section>
      <header className="month-nav">
        <Link className="month-nav__arrow" to={`/mes/${ymAdd(ym, -1)}`} aria-label="Mes anterior">
          ‹
        </Link>
        <h1 className="month-nav__title">{ymLabel(ym)}</h1>
        <Link className="month-nav__arrow" to={`/mes/${ymAdd(ym, 1)}`} aria-label="Mes siguiente">
          ›
        </Link>
      </header>
      {/* `key` reinicia el estado al cambiar de mes. */}
      <MonthBody key={ym} ym={ym} />
    </section>
  );
}

type State =
  { kind: 'loading' } | { kind: 'error' } | { kind: 'missing' } | { kind: 'open'; month: Month };

function MonthBody({ ym }: { ym: number }) {
  const repo = useRepo();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    repo
      .getMonth(ym)
      .then((month) => {
        if (!cancelled) setState(month ? { kind: 'open', month } : { kind: 'missing' });
      })
      .catch(() => {
        if (!cancelled) setState({ kind: 'error' });
      });
    return () => {
      cancelled = true;
    };
  }, [repo, ym, attempt]);

  switch (state.kind) {
    case 'loading':
      return (
        <p className="placeholder" role="status">
          Cargando…
        </p>
      );
    case 'error':
      return (
        <div className="card">
          <p className="form-error" role="alert">
            No se pudo cargar el mes. Comprueba la conexión.
          </p>
          <button
            className="button"
            type="button"
            onClick={() => {
              setState({ kind: 'loading' });
              setAttempt((n) => n + 1);
            }}
          >
            Reintentar
          </button>
        </div>
      );
    case 'missing':
      return <MonthPreviewCard ym={ym} onOpened={(month) => setState({ kind: 'open', month })} />;
    case 'open':
      return (
        <OpenMonthView
          month={state.month}
          onMonthChange={(month) => setState({ kind: 'open', month })}
        />
      );
  }
}
