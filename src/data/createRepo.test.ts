import { describe, expect, it } from 'vitest';
import { MemoryRepo } from './MemoryRepo';
import { SupabaseRepo } from './SupabaseRepo';
import { createRepo, selectBackend } from './createRepo';

describe('selectBackend', () => {
  it('con URL y clave usa Supabase (quitando espacios)', () => {
    expect(
      selectBackend({
        VITE_SUPABASE_URL: ' https://abc.supabase.co ',
        VITE_SUPABASE_ANON_KEY: ' sb_publishable_x ',
      }),
    ).toEqual({ kind: 'supabase', url: 'https://abc.supabase.co', anonKey: 'sb_publishable_x' });
  });

  it('sin variables, o vacías, usa el modo demo', () => {
    expect(selectBackend({})).toEqual({ kind: 'demo', reason: 'sin-config' });
    expect(selectBackend({ VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' })).toEqual({
      kind: 'demo',
      reason: 'sin-config',
    });
  });

  it('con solo una de las dos variables, modo demo', () => {
    expect(selectBackend({ VITE_SUPABASE_URL: 'https://abc.supabase.co' })).toEqual({
      kind: 'demo',
      reason: 'config-incompleta',
    });
    expect(selectBackend({ VITE_SUPABASE_ANON_KEY: 'x' })).toEqual({
      kind: 'demo',
      reason: 'config-incompleta',
    });
  });

  it('con una URL que no es http(s), modo demo', () => {
    expect(
      selectBackend({ VITE_SUPABASE_URL: 'abc.supabase.co', VITE_SUPABASE_ANON_KEY: 'x' }),
    ).toEqual({ kind: 'demo', reason: 'url-no-valida' });
  });
});

describe('createRepo', () => {
  it('devuelve un SupabaseRepo con configuración', () => {
    const { repo, backend } = createRepo({
      VITE_SUPABASE_URL: 'https://abc.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'sb_publishable_x',
    });
    expect(backend.kind).toBe('supabase');
    expect(repo).toBeInstanceOf(SupabaseRepo);
  });

  it('devuelve un MemoryRepo que persiste en el almacenamiento dado', async () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
    const { repo, backend } = createRepo({}, storage);
    expect(backend.kind).toBe('demo');
    expect(repo).toBeInstanceOf(MemoryRepo);

    await repo.seedFromExcel();
    expect(data.size).toBe(1);
    expect(await createRepo({}, storage).repo.isEmpty()).toBe(false);
  });
});
