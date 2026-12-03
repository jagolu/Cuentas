// Elige el repositorio según las variables de entorno:
// con VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY → Supabase; si no → modo demo (datos en el navegador).
import { createClient } from '@supabase/supabase-js';
import { MemoryRepo } from './MemoryRepo';
import type { KeyValueStorage } from './MemoryRepo';
import type { Repo } from './Repo';
import { SupabaseRepo } from './SupabaseRepo';

export interface SupabaseEnv {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
}

export type DemoReason = 'sin-config' | 'config-incompleta' | 'url-no-valida';

export type Backend =
  { kind: 'supabase'; url: string; anonKey: string } | { kind: 'demo'; reason: DemoReason };

export function selectBackend(env: SupabaseEnv): Backend {
  const url = env.VITE_SUPABASE_URL?.trim() ?? '';
  const anonKey = env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';
  if (!url && !anonKey) return { kind: 'demo', reason: 'sin-config' };
  if (!url || !anonKey) return { kind: 'demo', reason: 'config-incompleta' };
  if (!/^https?:\/\/\S+$/.test(url)) return { kind: 'demo', reason: 'url-no-valida' };
  return { kind: 'supabase', url, anonKey };
}

export function createRepo(
  env: SupabaseEnv,
  storage?: KeyValueStorage,
): { repo: Repo; backend: Backend } {
  const backend = selectBackend(env);
  const repo =
    backend.kind === 'supabase'
      ? new SupabaseRepo(createClient(backend.url, backend.anonKey))
      : new MemoryRepo({ storage: storage ?? browserStorage() });
  return { repo, backend };
}

/** localStorage si existe y se puede usar (en modo privado o en tests puede no estar). */
function browserStorage(): KeyValueStorage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}
