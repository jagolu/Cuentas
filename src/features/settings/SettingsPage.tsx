import { useState } from 'react';
import { useAuth } from '../auth/AuthContext';

export function SettingsPage() {
  const { auth, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignOut() {
    setBusy(true);
    setError(null);
    try {
      await signOut();
    } catch {
      setError('No se pudo cerrar la sesión. Inténtalo de nuevo.');
      setBusy(false);
    }
  }

  return (
    <section>
      <h1>Ajustes</h1>
      <p className="placeholder">El resto de ajustes llega en la fase 5.</p>

      <h2 className="section-title">Datos</h2>
      {auth.status === 'signed-in' && (
        <p className="placeholder">Sesión iniciada como {auth.user.email}</p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button className="button" type="button" onClick={handleSignOut} disabled={busy}>
        {busy ? 'Cerrando sesión…' : 'Cerrar sesión'}
      </button>
    </section>
  );
}
