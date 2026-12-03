// Contexto con el repositorio elegido al arrancar. Las pantallas lo obtienen con useRepo().
import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { Backend } from './createRepo';
import type { Repo } from './Repo';

export interface RepoContextValue {
  repo: Repo;
  backend: Backend;
}

const RepoContext = createContext<RepoContextValue | null>(null);

export function RepoProvider({
  value,
  children,
}: {
  value: RepoContextValue;
  children: ReactNode;
}) {
  return <RepoContext.Provider value={value}>{children}</RepoContext.Provider>;
}

export function useRepoContext(): RepoContextValue {
  const ctx = useContext(RepoContext);
  if (!ctx) throw new Error('useRepo() necesita estar dentro de <RepoProvider>.');
  return ctx;
}

export const useRepo = (): Repo => useRepoContext().repo;
export const useBackend = (): Backend => useRepoContext().backend;
