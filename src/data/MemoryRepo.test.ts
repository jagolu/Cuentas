// Pruebas de humo de MemoryRepo. Los escenarios detallados (arrastre, cascadas, marcador…) van aparte.
import { describe, expect, it } from 'vitest';
import { SEED_CATEGORIES, SEED_RECURRING } from '../domain';
import { DEMO_USER, MemoryRepo } from './MemoryRepo';
import type { KeyValueStorage } from './MemoryRepo';

function fakeStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
}

describe('MemoryRepo (humo)', () => {
  it('en modo demo hay sesión iniciada y se puede cerrar', async () => {
    const repo = new MemoryRepo();
    expect(await repo.currentUser()).toEqual(DEMO_USER);
    await repo.signOut();
    expect(await repo.currentUser()).toBeNull();
  });

  it('sembrar y abrir diciembre 2026 con los recurrentes como previstos', async () => {
    const repo = new MemoryRepo();
    expect(await repo.isEmpty()).toBe(true);
    await repo.seedFromExcel();
    expect(await repo.isEmpty()).toBe(false);
    await expect(repo.seedFromExcel()).rejects.toThrow();

    const month = await repo.openMonth(202612);
    expect(month).toMatchObject({ ym: 202612, base_income: 2393, savings: 500, carry_over: 0 });
    await expect(repo.openMonth(202612)).rejects.toThrow('diciembre 2026 ya está abierto');

    const data = await repo.monthData(month);
    expect(data.categories).toHaveLength(SEED_CATEGORIES.length);
    expect(data.movements).toHaveLength(SEED_RECURRING.length);
    expect(data.movements.every((m) => m.status === 'previsto')).toBe(true);
    expect(data.summary.pendingTotal).toBeGreaterThan(0);
  });

  it('crea, edita y lista categorías ordenadas', async () => {
    const repo = new MemoryRepo();
    const base = {
      grp: 'opcional',
      budget: 10.005,
      pool: ' ',
      external: false,
      active: true,
    } as const;
    const b = await repo.saveCategory({ ...base, name: 'B', sort: 2 });
    await repo.saveCategory({ ...base, name: 'A', sort: 1 });
    await repo.saveCategory({ ...base, id: b, name: 'B editada', sort: 2 });

    const list = await repo.listCategories();
    expect(list.map((c) => c.name)).toEqual(['A', 'B editada']);
    expect(list[0]).toMatchObject({ budget: 10.01, pool: null });
  });

  it('persiste en el almacenamiento y se recupera al crear otro repo', async () => {
    const storage = fakeStorage();
    const repo = new MemoryRepo({ storage });
    await repo.seedFromExcel();
    await repo.openMonth(202612);

    const again = new MemoryRepo({ storage });
    expect((await again.listMonths()).map((m) => m.ym)).toEqual([202612]);
    expect(await again.isEmpty()).toBe(false);
  });

  it('si el almacenamiento está corrupto, empieza vacío', async () => {
    const storage = fakeStorage();
    storage.data.set('cuentas-demo', '{no es json');
    expect(await new MemoryRepo({ storage }).isEmpty()).toBe(true);
  });
});
