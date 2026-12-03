import { useState } from 'react';
import { useRepo } from '../../data/RepoContext';
import { backupFileName } from '../../domain';
import { useAuth } from '../auth/AuthContext';

/** Copia de seguridad en JSON y cerrar sesión. */
export function DataSettings() {
  const repo = useRepo();
  const { auth, signOut } = useAuth();
  const [busy, setBusy] = useState<'backup' | 'signout' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setBusy('backup');
    setError(null);
    try {
      const backup = await repo.exportAll();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = backupFileName();
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('No se pudo generar la copia. Comprueba la conexión.');
    } finally {
      setBusy(null);
    }
  }

  async function handleSignOut() {
    setBusy('signout');
    setError(null);
    try {
      await signOut();
    } catch {
      setError('No se pudo cerrar la sesión. Inténtalo de nuevo.');
      setBusy(null);
    }
  }

  return (
    <div className="card">
      <button className="button" type="button" onClick={download} disabled={busy !== null}>
        {busy === 'backup' ? 'Preparando copia…' : 'Descargar copia de seguridad (JSON)'}
      </button>
      {auth.status === 'signed-in' && (
        <p className="placeholder">Sesión iniciada como {auth.user.email}</p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button className="button" type="button" onClick={handleSignOut} disabled={busy !== null}>
        {busy === 'signout' ? 'Cerrando sesión…' : 'Cerrar sesión'}
      </button>
    </div>
  );
}
