// Deudas y abonos en MemoryRepo (spec 07 §4).
import { describe, expect, it } from 'vitest';
import { MemoryRepo } from './MemoryRepo';
import type { KeyValueStorage } from './MemoryRepo';
import type { DebtInput } from './Repo';

const carlos: DebtInput = {
  name: ' Carlos ',
  direction: 'me_deben',
  total: 600.004,
  category_id: null,
  note: '',
  closed: false,
  sort: 1,
};

async function withDebt(total = 60) {
  const repo = new MemoryRepo();
  const debtId = await repo.saveDebt({ ...carlos, total });
  const pay = (ym: number, amount: number) =>
    repo.saveDebtPayment({ debt_id: debtId, ym, amount, status: 'pendiente', concept: '' });
  return { repo, debtId, pay };
}

describe('deudas', () => {
  it('crea, edita y lista ordenadas por sort y nombre, con importes redondeados', async () => {
    const repo = new MemoryRepo();
    const c = await repo.saveDebt(carlos);
    await repo.saveDebt({ ...carlos, name: 'César', direction: 'debo', total: 250, sort: 0 });
    await repo.saveDebt({ ...carlos, id: c, note: ' cumple ' });

    const list = await repo.listDebts();
    expect(list.map((d) => d.name)).toEqual(['César', 'Carlos']);
    expect(list[1]).toMatchObject({ id: c, name: 'Carlos', total: 600, note: 'cumple' });
  });

  it('falla con una categoría que no existe', async () => {
    const repo = new MemoryRepo();
    await expect(repo.saveDebt({ ...carlos, category_id: 'nope' })).rejects.toThrow();
  });

  it('borrar la categoría deja la deuda sin categoría (on delete set null)', async () => {
    const repo = new MemoryRepo();
    const cat = await repo.saveCategory({
      name: 'Ajustes',
      grp: 'opcional',
      budget: 0,
      pool: null,
      external: false,
      sort: 1,
      active: true,
    });
    const id = await repo.saveDebt({ ...carlos, category_id: cat });
    await repo.deleteCategory(cat);
    expect((await repo.listDebts()).find((d) => d.id === id)?.category_id).toBeNull();
  });

  it('borrar la deuda borra sus abonos en cascada', async () => {
    const { repo, debtId, pay } = await withDebt();
    const other = await repo.saveDebt({ ...carlos, name: 'Ana', total: 56 });
    await pay(202612, 20);
    await repo.saveDebtPayment({
      debt_id: other,
      ym: 202612,
      amount: 10,
      status: 'pendiente',
      concept: '',
    });

    await repo.deleteDebt(debtId);

    expect((await repo.listDebts()).map((d) => d.name)).toEqual(['Ana']);
    expect((await repo.listDebtPayments()).map((p) => p.debt_id)).toEqual([other]);
  });
});

describe('abonos', () => {
  it('crea, edita y borra; lista por mes', async () => {
    const { repo, debtId, pay } = await withDebt();
    const b = await pay(202701, 20.004);
    await pay(202612, 20);
    await repo.saveDebtPayment({
      id: b,
      debt_id: debtId,
      ym: 202701,
      amount: -30,
      status: 'pagado',
      concept: ' Regalo cumple ',
    });

    let list = await repo.listDebtPayments();
    expect(list.map((p) => p.ym)).toEqual([202612, 202701]);
    expect(list[1]).toEqual({
      id: b,
      debt_id: debtId,
      ym: 202701,
      amount: -30,
      status: 'pagado',
      concept: 'Regalo cumple',
    });

    await repo.deleteDebtPayment(b);
    list = await repo.listDebtPayments();
    expect(list.map((p) => p.ym)).toEqual([202612]);
  });

  it('falla si la deuda no existe', async () => {
    const repo = new MemoryRepo();
    await expect(
      repo.saveDebtPayment({
        debt_id: 'x',
        ym: 202612,
        amount: 1,
        status: 'pendiente',
        concept: '',
      }),
    ).rejects.toThrow();
  });
});

describe('replanDebtPayment (casos D de la spec 07)', () => {
  const amounts = async (repo: MemoryRepo) =>
    (await repo.listDebtPayments()).map((p) => [p.ym, p.amount, p.status]);

  it('D1: no ha pagado → mes extra al final', async () => {
    const { repo, pay } = await withDebt();
    const first = await pay(202612, 20);
    await pay(202701, 20);
    await pay(202702, 20);

    await repo.replanDebtPayment(first, 0, 'extra');

    expect(await amounts(repo)).toEqual([
      [202612, 0, 'pagado'],
      [202701, 20, 'pendiente'],
      [202702, 20, 'pendiente'],
      [202703, 20, 'pendiente'],
    ]);
  });

  it('D4: repartir 25 entre 3', async () => {
    const { repo, pay } = await withDebt(100);
    const first = await pay(202612, 25);
    for (const ym of [202701, 202702, 202703]) await pay(ym, 25);

    await repo.replanDebtPayment(first, 0, 'spread');

    expect((await repo.listDebtPayments()).map((p) => p.amount)).toEqual([0, 33.33, 33.33, 33.34]);
  });

  it('D5: perdonar', async () => {
    const { repo, pay } = await withDebt();
    const first = await pay(202612, 20);
    await pay(202701, 20);

    await repo.replanDebtPayment(first, 0, 'forgive');

    expect(await amounts(repo)).toEqual([
      [202612, 0, 'pagado'],
      [202612, 20, 'perdonado'],
      [202701, 20, 'pendiente'],
    ]);
  });

  it('pagó de más: borra los pendientes que llegan a 0', async () => {
    const { repo, pay } = await withDebt();
    const first = await pay(202612, 20);
    await pay(202701, 20);
    await pay(202702, 20);

    await repo.replanDebtPayment(first, 45, 'extra');

    expect(await amounts(repo)).toEqual([
      [202612, 45, 'pagado'],
      [202701, 15, 'pendiente'],
    ]);
  });

  it('abono inexistente: falla sin tocar nada', async () => {
    const { repo, pay } = await withDebt();
    await pay(202612, 20);
    const before = await repo.listDebtPayments();
    await expect(repo.replanDebtPayment('nope', 0, 'extra')).rejects.toThrow();
    expect(await repo.listDebtPayments()).toEqual(before);
  });
});

describe('copia y persistencia', () => {
  it('exportAll incluye deudas y abonos', async () => {
    const { repo, debtId, pay } = await withDebt();
    await pay(202612, 20);
    const backup = await repo.exportAll();
    expect(backup.debts.map((d) => d.id)).toEqual([debtId]);
    expect(backup.debt_payments).toHaveLength(1);
  });

  it('se guardan en el almacenamiento, y los datos antiguos sin deudas cargan vacíos', async () => {
    const data = new Map<string, string>();
    const storage: KeyValueStorage = {
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => void data.set(k, v),
    };
    const repo = new MemoryRepo({ storage });
    const id = await repo.saveDebt(carlos);
    await repo.saveDebtPayment({
      debt_id: id,
      ym: 202612,
      amount: 20,
      status: 'pendiente',
      concept: '',
    });
    const again = new MemoryRepo({ storage });
    expect(await again.listDebts()).toHaveLength(1);
    expect(await again.listDebtPayments()).toHaveLength(1);

    data.set('cuentas-demo', JSON.stringify({ categories: [], months: [] }));
    const old = new MemoryRepo({ storage });
    expect(await old.listDebts()).toEqual([]);
    expect(await old.listDebtPayments()).toEqual([]);
  });
});
