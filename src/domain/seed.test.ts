import { describe, expect, it } from 'vitest';
import { sumBy } from './money';
import { SEED_CATEGORIES, SEED_RECURRING, SEED_SETTINGS } from './seed';

describe('seed de la plantilla Default', () => {
  it('ajustes generales: base 2.393 € y ahorro 500 €', () => {
    expect(SEED_SETTINGS).toEqual({ base_income: 2393, savings_default: 500 });
  });

  it('14 categorías con keys únicas, sort 1..14 y valores por defecto', () => {
    expect(SEED_CATEGORIES).toHaveLength(14);
    expect(new Set(SEED_CATEGORIES.map((c) => c.key)).size).toBe(14);
    expect(SEED_CATEGORIES.map((c) => c.sort)).toEqual(Array.from({ length: 14 }, (_, i) => i + 1));
    expect(SEED_CATEGORIES.filter((c) => c.grp === 'fijo')).toHaveLength(8);
    expect(SEED_CATEGORIES.filter((c) => c.external).map((c) => c.key)).toEqual(['cajarural']);
    const gato = SEED_CATEGORIES.find((c) => c.key === 'gato');
    expect(gato).toMatchObject({ name: 'Gato', budget: 110, pool: null, external: false, sort: 8 });
  });

  it('bolsas: Javi (Jueguitos + Javi otros) y Necesarios + Inútiles', () => {
    const pools = (p: string) => SEED_CATEGORIES.filter((c) => c.pool === p).map((c) => c.key);
    expect(pools('Javi')).toEqual(['jueguitos', 'javiotros']);
    expect(pools('Necesarios + Inútiles')).toEqual(['necesarios', 'inutiles']);
  });

  it('18 recurrentes enlazados a categorías existentes, sort 1..18', () => {
    const keys = new Set(SEED_CATEGORIES.map((c) => c.key));
    expect(SEED_RECURRING).toHaveLength(18);
    for (const r of SEED_RECURRING) expect(keys.has(r.cat), r.concept).toBe(true);
    expect(SEED_RECURRING.map((r) => r.sort)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1));
    expect(sumBy(SEED_RECURRING, (r) => r.amount)).toBe(1510.35);
  });

  it('huchas con cuotas e inicio; el resto sin contador', () => {
    const huchas = SEED_RECURRING.filter((r) => r.installments);
    expect(huchas).toHaveLength(7);
    for (const h of huchas) expect(h.start_ym).not.toBeNull();
    expect(SEED_RECURRING.find((r) => r.concept === 'Netflix')).toMatchObject({
      installments: null,
      start_ym: null,
    });
    expect(SEED_RECURRING.find((r) => r.concept === 'Hucha pienso')).toMatchObject({
      installments: 2,
      start_ym: 202612,
    });
  });

  it('pagos aplazados: Amazon, Furbo y Crunchyroll (spec 07)', () => {
    expect(SEED_RECURRING.filter((r) => r.deferred).map((r) => r.concept)).toEqual([
      'Amazon',
      'Furbo',
      'Crunchyroll',
    ]);
    for (const r of SEED_RECURRING.filter((x) => x.deferred)) {
      expect(r.installments, r.concept).toBe(12);
    }
  });
});
