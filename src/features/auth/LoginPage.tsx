import { useState } from 'react';
import type { FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router';
import { DemoBanner } from '../../components/DemoBanner';
import { useAuth } from './AuthContext';
import { safeRedirect } from './redirect';

/** Login con email y contraseña (spec 03). No hay registro: el usuario se crea en Supabase. */
export function LoginPage() {
  const { auth, signIn } = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const state: unknown = location.state;
  const from = safeRedirect(
    state && typeof state === 'object' && 'from' in state ? state.from : undefined,
  );

  if (auth.status === 'signed-in') return <Navigate to={from} replace />;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
    } catch {
      setError('Email o contraseña incorrectos');
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <DemoBanner />
      <form className="login__card" onSubmit={handleSubmit}>
        <h1 className="login__title">Cuentas</h1>
        <label className="field">
          <span className="field__label">Email</span>
          <input
            className="field__input"
            type="email"
            name="email"
            autoComplete="username"
            inputMode="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="field">
          <span className="field__label">Contraseña</span>
          <input
            className="field__input"
            type="password"
            name="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button className="button button--primary" type="submit" disabled={busy}>
          {busy ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </div>
  );
}
