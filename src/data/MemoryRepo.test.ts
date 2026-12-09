// Pruebas de humo de MemoryRepo. Los escenarios detallados están en MemoryRepo.escenarios.test.ts.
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

  it('reordenar pagos: los nuevos salen al final y el orden elegido se guarda', async () => {
    const repo = new MemoryRepo();
    await repo.seedFromExcel();
    const month = await repo.openMonth(202612);
    const [cat, other] = (await repo.monthData(month)).categories;
    const catId = cat?.id ?? '';
    const otherId = other?.id ?? '';
    const inCat = async (id = catId) =>
      (await repo.monthData(month)).movements.filter((m) => m.category_id === id);

    const base = {
      month_id: month.id,
      category_id: catId,
      amount: 5,
      status: 'cobrado',
      recurring_id: null,
    } as const;
    const before = (await inCat()).map((m) => m.id);
    // Con fecha anterior a los previstos, pero sale al final de su categoría.
    const late = await repo.saveMovement({ ...base, date: '2026-12-01', concept: 'tarde' });
    expect((await inCat()).map((m) => m.id)).toEqual([...before, late]);

    const wanted = [late, ...before.slice().reverse()];
    await repo.reorderMovements(wanted);
    expect((await inCat()).map((m) => m.id)).toEqual(wanted);

    // Editarlo no lo mueve; cambiarlo de categoría lo pone al final de la nueva.
    await repo.saveMovement({ ...base, id: late, date: '2026-12-20', concept: 'tarde 2' });
    expect((await inCat()).map((m) => m.id)).toEqual(wanted);
    await repo.saveMovement({
      ...base,
      id: late,
      category_id: otherId,
      date: '2026-12-01',
      concept: 'x',
    });
    expect((await inCat(otherId)).at(-1)?.id).toBe(late);
  });

  it('grupos de pagos: agrupar, conservar al editar, soltar al cambiar de categoría', async () => {
    const repo = new MemoryRepo();
    await repo.seedFromExcel();
    const month = await repo.openMonth(202612);
    const [cat, other] = (await repo.monthData(month)).categories;
    const catId = cat?.id ?? '';
    const otherId = other?.id ?? '';
    const base = {
      month_id: month.id,
      category_id: catId,
      date: '2026-12-03',
      status: 'cobrado',
      recurring_id: null,
    } as const;
    const a = await repo.saveMovement({ ...base, amount: 12.5, concept: 'Pedido 1' });
    const b = await repo.saveMovement({ ...base, amount: 7.25, concept: 'Pedido 2' });
    const groupOf = async (id: string) => (await repo.getMovement(id))?.pay_group;

    // Nace suelto y se agrupa con el nombre recortado.
    expect(await groupOf(a)).toBeNull();
    await repo.setPayGroup([a, b], '  Amazon  ');
    expect(await groupOf(a)).toBe('Amazon');
    expect(await groupOf(b)).toBe('Amazon');

    // Editarlo en su categoría conserva el grupo.
    await repo.saveMovement({ ...base, id: a, amount: 13, concept: 'Pedido 1 bis' });
    expect(await groupOf(a)).toBe('Amazon');

    // Cambiarlo de categoría lo deja suelto; desagrupar con null.
    await repo.saveMovement({ ...base, id: b, category_id: otherId, amount: 7.25, concept: 'x' });
    expect(await groupOf(b)).toBeNull();
    await repo.setPayGroup([a], null);
    expect(await groupOf(a)).toBeNull();

    // Un nombre en blanco también desagrupa.
    await repo.setPayGroup([a], '   ');
    expect(await groupOf(a)).toBeNull();
  });

  it('validar: nace sin validar, se conserva al editar y se puede deshacer', async () => {
    const storage = fakeStorage();
    const repo = new MemoryRepo({ storage });
    await repo.seedFromExcel();
    const month = await repo.openMonth(202612);
    const data = await repo.monthData(month);
    // Los previstos que crea abrir el mes nacen sin validar.
    expect(data.movements.length).toBeGreaterThan(0);
    expect(data.movements.every((m) => !m.validated)).toBe(true);

    const base = {
      month_id: month.id,
      category_id: data.categories[0]?.id ?? '',
      date: '2026-12-03',
      status: 'cobrado',
      recurring_id: null,
    } as const;
    const a = await repo.saveMovement({ ...base, amount: 62.35, concept: 'Súper' });
    const b = await repo.saveMovement({ ...base, amount: -20, concept: 'Devolución' });
    const validatedOf = async (id: string) => (await repo.getMovement(id))?.validated;
    expect(await validatedOf(a)).toBe(false);

    await repo.setValidated([a, b], true);
    expect(await validatedOf(a)).toBe(true);
    expect(await validatedOf(b)).toBe(true);

    // Editarlo lo conserva y no cambia el importe del resumen.
    await repo.saveMovement({ ...base, id: a, amount: 62.4, concept: 'Súper' });
    const after = await repo.getMovement(a);
    expect(after?.validated).toBe(true);
    expect(after?.amount).toBe(62.4);

    // Deshacer y persistencia en el almacenamiento.
    await repo.setValidated([b], false);
    const reloaded = new MemoryRepo({ storage });
    expect((await reloaded.getMovement(a))?.validated).toBe(true);
    expect((await reloaded.getMovement(b))?.validated).toBe(false);
  });

  it('datos del modo demo de antes de la 0011: sin validar', async () => {
    const storage = fakeStorage();
    const repo = new MemoryRepo({ storage });
    await repo.seedFromExcel();
    await repo.openMonth(202612);
    const raw = JSON.parse(storage.data.get('cuentas-demo') ?? '{}') as {
      movements: Record<string, unknown>[];
    };
    for (const m of raw.movements) delete m.validated;
    storage.data.set('cuentas-demo', JSON.stringify(raw));
    const month = await new MemoryRepo({ storage }).getMonth(202612);
    const data = month ? await new MemoryRepo({ storage }).monthData(month) : null;
    expect(data?.movements.every((m) => m.validated === false)).toBe(true);
  });

  it('si el almacenamiento está corrupto, empieza vacío', async () => {
    const storage = fakeStorage();
    storage.data.set('cuentas-demo', '{no es json');
    expect(await new MemoryRepo({ storage }).isEmpty()).toBe(true);
  });
});
