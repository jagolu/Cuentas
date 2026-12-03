import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from './AuthContext';

/** Protege las rutas hijas: sin sesión, manda a /login recordando de dónde venía. */
export function RequireAuth() {
  const { auth } = useAuth();
  const location = useLocation();

  if (auth.status === 'loading') {
    return (
      <p className="auth-loading" role="status">
        Cargando…
      </p>
    );
  }
  if (auth.status === 'signed-out') {
    const from = location.pathname + location.search + location.hash;
    return <Navigate to="/login" replace state={{ from }} />;
  }
  return <Outlet />;
}
