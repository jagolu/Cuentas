// Estado de la sesión. Al arrancar pregunta al repo si ya hay sesión guardada
// (supabase-js la conserva en localStorage, así que sobrevive a recargas).
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useRepo } from '../../data/RepoContext';
import type { User } from '../../data/Repo';

export type AuthState =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'signed-in'; user: User };

interface AuthContextValue {
  auth: AuthState;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const repo = useRepo();
  const [auth, setAuth] = useState<AuthState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    repo
      .currentUser()
      .then((user) => {
        if (!cancelled) setAuth(user ? { status: 'signed-in', user } : { status: 'signed-out' });
      })
      .catch(() => {
        if (!cancelled) setAuth({ status: 'signed-out' });
      });
    return () => {
      cancelled = true;
    };
  }, [repo]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const user = await repo.signIn(email, password);
      setAuth({ status: 'signed-in', user });
    },
    [repo],
  );

  const signOut = useCallback(async () => {
    await repo.signOut();
    setAuth({ status: 'signed-out' });
  }, [repo]);

  const value = useMemo(() => ({ auth, signIn, signOut }), [auth, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth() necesita estar dentro de <AuthProvider>.');
  return ctx;
}
