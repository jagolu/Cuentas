import { useEffect, useState } from 'react';
import { Outlet } from 'react-router';
import { useRepo } from '../../data/RepoContext';
import { isStartEmptyChosen, rememberStartEmpty, sessionStore } from './firstRun';
import { WelcomePage } from './WelcomePage';

type View = 'loading' | 'welcome' | 'app' | 'error';

/** Si no hay categorías, muestra la bienvenida en lugar de las pestañas. */
export function FirstRunGate() {
  const repo = useRepo();
  const [view, setView] = useState<View>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    repo
      .isEmpty()
      .then((empty) => {
        if (cancelled) return;
        setView(empty && !isStartEmptyChosen(sessionStore()) ? 'welcome' : 'app');
      })
      .catch(() => {
        if (!cancelled) setView('error');
      });
    return () => {
      cancelled = true;
    };
  }, [repo, attempt]);

  if (view === 'loading') {
    return (
      <p className="auth-loading" role="status">
        Cargando…
      </p>
    );
  }
  if (view === 'error') {
    return (
      <div className="auth-loading">
        <p className="form-error" role="alert">
          No se pudieron cargar tus datos. Comprueba la conexión.
        </p>
        <button
          className="button"
          type="button"
          onClick={() => {
            setView('loading');
            setAttempt((n) => n + 1);
          }}
        >
          Reintentar
        </button>
      </div>
    );
  }
  if (view === 'welcome') {
    return (
      <WelcomePage
        onSeeded={() => setView('app')}
        onStartEmpty={() => {
          rememberStartEmpty(sessionStore());
          setView('app');
        }}
      />
    );
  }
  return <Outlet />;
}
