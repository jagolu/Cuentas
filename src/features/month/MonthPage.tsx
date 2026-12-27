import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { useWideScreen } from '../../components/useMediaQuery';
import { useRepo } from '../../data/RepoContext';
import type { Month } from '../../domain';
import { parseYm, ymAdd, ymLabel } from '../../domain';
import { ExpandAllButton, ExpandAllProvider } from './expandAll';
import { useRequestedMovement } from './focusMovement';
import { rememberLastViewedMonth } from './lastViewedMonth';
import { MonthPreviewCard } from './MonthPreviewCard';
import { OpenMonthView } from './OpenMonthView';

/** Pantalla Mes (`/mes/:ym`): cabecera con navegación y el mes abierto o su vista previa. */
export function MonthPage() {
  const ym = parseYm(useParams().ym);
  useEffect(() => {
    if (ym !== null) rememberLastViewedMonth(ym);
  }, [ym]);
  if (ym === null) return <Navigate to="/mes" replace />;
  // `key` reinicia el estado al cambiar de mes.
  return <MonthBody key={ym} ym={ym} />;
}

interface HeaderProps {
  ym: number;
  onSettings?: () => void;
  onValidate?: () => void;
}

/**
 * `+ ‹ diciembre 2026 › ⚙` con ✓ (Validar) bajo el ⚙. El +/−, el ⚙ y el ✓ solo aparecen con el
 * mes abierto.
 */
function MonthHeader({ ym, onSettings, onValidate }: HeaderProps) {
  // En pantallas anchas todo se ve sin desplegar: no hace falta el «+» / «−».
  const wide = useWideScreen();
  return (
    <header className="month-nav">
      {onSettings && !wide ? (
        <ExpandAllButton className="month-nav__gear" />
      ) : (
        <span className="month-nav__gear" aria-hidden="true" />
      )}
      <Link className="month-nav__arrow" to={`/mes/${ymAdd(ym, -1)}`} aria-label="Mes anterior">
        ‹
      </Link>
      <h1 className="month-nav__title">{ymLabel(ym)}</h1>
      <Link className="month-nav__arrow" to={`/mes/${ymAdd(ym, 1)}`} aria-label="Mes siguiente">
        ›
      </Link>
      {onSettings ? (
        <div className="month-nav__side">
          <button
            className="month-nav__gear"
            type="button"
            onClick={onSettings}
            aria-label="Ajustes del mes"
          >
            ⚙
          </button>
          {onValidate && (
            <button
              className="month-nav__gear month-nav__validate"
              type="button"
              onClick={onValidate}
              aria-label="Validar pagos"
              title="Validar pagos"
            >
              ✓
            </button>
          )}
        </div>
      ) : (
        <span className="month-nav__gear" aria-hidden="true" />
      )}
    </header>
  );
}

type State =
  { kind: 'loading' } | { kind: 'error' } | { kind: 'missing' } | { kind: 'open'; month: Month };

function MonthBody({ ym }: { ym: number }) {
  const repo = useRepo();
  const focusMovementId = useRequestedMovement();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [validateOpen, setValidateOpen] = useState(false);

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

  /** Abierto o cerrado, pero con sus datos (spec 08). */
  const hasData = state.kind === 'open' && !state.month.snapshot;

  return (
    <ExpandAllProvider>
      <section>
        <MonthHeader
          ym={ym}
          onSettings={hasData ? () => setSettingsOpen(true) : undefined}
          onValidate={hasData ? () => setValidateOpen(true) : undefined}
        />
        {hasData && state.month.closed && (
          <p className="month-closed" role="status">
            🔒 Mes cerrado: solo lectura. Puedes reabrirlo desde ⚙.
          </p>
        )}
        {renderBody()}
      </section>
    </ExpandAllProvider>
  );

  function renderBody() {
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
        if (state.month.snapshot) {
          return (
            <div className="card">
              <p>Los datos de {ymLabel(ym)} se borraron. Su resumen sigue en Histórico.</p>
              <Link className="button month-settings__pdf" to="/historico">
                Ver en Histórico
              </Link>
            </div>
          );
        }
        return (
          <OpenMonthView
            month={state.month}
            focusMovementId={focusMovementId}
            onMonthChange={(month) => setState({ kind: 'open', month })}
            settingsOpen={settingsOpen}
            onCloseSettings={() => setSettingsOpen(false)}
            validateOpen={validateOpen}
            onCloseValidate={() => setValidateOpen(false)}
            onDeleted={() => {
              setSettingsOpen(false);
              setState({ kind: 'missing' });
            }}
          />
        );
    }
  }
}
