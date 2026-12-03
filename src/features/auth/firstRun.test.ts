import { describe, expect, it } from 'vitest';
import { isStartEmptyChosen, rememberStartEmpty } from './firstRun';

function fakeStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

const broken = {
  getItem: (): string | null => {
    throw new Error('bloqueado');
  },
  setItem: () => {
    throw new Error('bloqueado');
  },
};

describe('"Empezar vacío" se recuerda durante la sesión del navegador', () => {
  it('por defecto no está elegido', () => {
    expect(isStartEmptyChosen(fakeStorage())).toBe(false);
  });

  it('tras elegirlo, queda recordado', () => {
    const s = fakeStorage();
    rememberStartEmpty(s);
    expect(isStartEmptyChosen(s)).toBe(true);
  });

  it('sin almacenamiento o si falla, no rompe y se trata como no elegido', () => {
    expect(isStartEmptyChosen(undefined)).toBe(false);
    expect(isStartEmptyChosen(broken)).toBe(false);
    expect(() => rememberStartEmpty(broken)).not.toThrow();
    expect(() => rememberStartEmpty(undefined)).not.toThrow();
  });
});
