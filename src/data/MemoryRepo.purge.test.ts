// Borrar los datos de un mes (spec 08 §6, casos P1 a P8).
import { describe, expect, it } from 'vitest';
import {
  canPurgeMonth,
  debtSummary,
  groupPendingByMonth,
  historyRows,
  jarBalance,
  purgeError,
} from '../domain';
import { MemoryRepo } from './MemoryRepo';
import type { MovementInput } from './Repo';

const YM = 202612;
const JAN_1 = new Date(2027, 0, 1, 0, 5);

/** Diciembre 2026 de la spec, cerrado. El reloj del repo está en el 1 de enero de 2027. */
async function setup() {
  const repo = new MemoryRepo({ now: () => JAN_1 });
  await repo.saveSettings({ base_income: 2000, savings_default: 300 });
  const category = { pool: null, external: false, sort: 0, active: true };
  const casa = await repo.saveCategory({ ...category, name: 'Casa', grp: 'fijo', budget: 500 });
  const comida = await repo.saveCategory({
    ...category,
    name: 'Comida',
    grp: 'opcional',
    budget: 200,
  });
  const month = await repo.openMonth(YM);
  const viaje = await repo.saveCategory({
    ...category,
    name: 'Viaje',
    grp: 'opcional',
    budget: 0,
    month_id: month.id,
  });
  // La hucha se crea con el mes abierto: su cuota se apunta a mano.
  const jarId = await repo.saveRecurring({
    category_id: casa,
    concept: 'Hucha',
    amount: 10,
    installments: 12,
    start_ym: YM,
    initial_status: 'interno',
    jar_group: null,
    deferred: false,
    initial_balance: 0,
    active: true,
    sort: 0,
  });
  const add = (
    concept: string,
    category_id: string,
    amount: number,
    o: Partial<MovementInput> = {},
  ) =>
    repo.saveMovement({
      month_id: month.id,
      category_id,
      date: '2026-12-10',
      amount,
      concept,
      status: 'cobrado',
      recurring_id: null,
      ...o,
    });
  const alquiler = await add('Alquiler', casa, 500);
  const hucha = await add('Hucha', casa, 10, { status: 'interno', recurring_id: jarId });
  const super_ = await add('Súper', comida, 150);
  const hotel = await add('Hotel', viaje, 80);
  const cena = await add('Cena', comida, 60);
  const debtId = await repo.saveDebt({
    name: 'Carlos',
    direction: 'me_deben',
    total: 100,
    category_id: null,
    note: '',
    closed: false,
    sort: 0,
  });
  await repo.setMovementCovers(cena, [{ debt_id: debtId, amount: 30 }]);
  await repo.saveMonth(month.id, { closed: true });

  const concepts = async () =>
    (await repo.exportAll()).movements
      .filter((m) => m.month_id === month.id)
      .map((m) => m.concept)
      .sort();
  const remaining = async () =>
    debtSummary({ id: debtId, total: 100 }, await repo.listDebtPayments(), YM).remaining;
  const saved = async () => {
    const jar = (await repo.listRecurring()).find((r) => r.id === jarId)!;
    return jarBalance(jar, await repo.listJarMovements(), await repo.listDebts(), YM);
  };
  const rows = async () => historyRows(await repo.history(), 300, JAN_1);
  return {
    repo,
    month,
    casa,
    comida,
    viaje,
    jarId,
    debtId,
    alquiler,
    hucha,
    super_,
    hotel,
    cena,
    add,
    concepts,
    remaining,
    saved,
    rows,
  };
}

describe('borrar los datos de un mes (spec 08)', () => {
  it('P1: solo cerrado y desde el día 1 del mes siguiente', () => {
    const closed = { ym: YM, closed: true };
    expect(canPurgeMonth(closed, new Date(2026, 11, 31, 23, 59))).toBe(false);
    expect(canPurgeMonth(closed, new Date(2027, 0, 1))).toBe(true);
    expect(canPurgeMonth({ ym: YM, closed: false }, new Date(2027, 0, 1))).toBe(false);
    expect(purgeError(closed, [], new Date(2026, 11, 31))).toMatch('Todavía no ha terminado');
  });

  it('P2: con previstos no borra nada', async () => {
    const { repo, month, add, comida, concepts } = await setup();
    await add('Regalo', comida, 5, { status: 'previsto' });
    const before = await concepts();
    await expect(repo.purgeMonth(month.id)).rejects.toThrow('1 previsto sin cobrar');
    expect(await concepts()).toEqual(before);
    expect((await repo.getMonth(YM))?.snapshot ?? null).toBeNull();
  });

  it('P3: el Histórico no cambia y se guarda el total por categoría', async () => {
    const { repo, month, viaje, rows } = await setup();
    const [before] = await rows();
    expect(before).toMatchObject({ resto: 910, canPurge: true, href: '/mes/202612' });
    expect(before!.groups.map((g) => g.real)).toEqual([510, 280, 300]);

    await repo.purgeMonth(month.id);
    const [after] = await rows();
    expect(after).toEqual({ ...before, canPurge: false, href: null });
    const snapshot = (await repo.getMonth(YM))!.snapshot!;
    expect(Object.fromEntries(snapshot.categories.map((c) => [c.name, c.spent]))).toEqual({
      Casa: 510,
      Comida: 180,
      Viaje: 80,
    });
    const backup = await repo.exportAll();
    expect(backup.month_budgets).toEqual([]);
    expect(backup.categories.some((c) => c.id === viaje)).toBe(false);
  });

  it('los colores guardados no dependen de los ajustes posteriores', async () => {
    const { repo, month } = await setup();
    await repo.purgeMonth(month.id);
    const [row] = historyRows(await repo.history(), 999, JAN_1);
    expect(row!.groups[2]!.tone).toBe('ok');
  });

  it('P4: las deudas y sus movimientos no cambian', async () => {
    const { repo, month, concepts, remaining } = await setup();
    const [debts, payments, linked] = [
      await repo.listDebts(),
      await repo.listDebtPayments(),
      await repo.listDebtMovements(),
    ];
    const before = await remaining();
    expect(before).toBe(130);
    await repo.purgeMonth(month.id);
    expect(await remaining()).toBe(130);
    expect(await repo.listDebts()).toEqual(debts);
    expect(await repo.listDebtPayments()).toEqual(payments);
    expect(await repo.listDebtMovements()).toEqual(linked);
    expect(await concepts()).toEqual(['Carlos (su parte)', 'Cena']);
  });

  it('P5: el saldo de la hucha no cambia, se conserve o no su cuota', async () => {
    const purged = await setup();
    expect(await purged.saved()).toBe(10);
    await purged.repo.purgeMonth(purged.month.id);
    expect(await purged.saved()).toBe(10);

    // Cobrada tras el marcador, la cuota se conserva: no puede contar dos veces.
    const kept = await setup();
    await kept.repo.setCheckpoint(kept.alquiler);
    await kept.add('Cuota 2', kept.casa, 10, { recurring_id: kept.jarId });
    expect(await kept.saved()).toBe(20);
    await kept.repo.purgeMonth(kept.month.id);
    expect(await kept.concepts()).toContain('Cuota 2');
    expect(await kept.saved()).toBe(20);
  });

  it('P6: enero arranca con el resto guardado y «Me lo ha pagado» sigue funcionando', async () => {
    const { repo, month, comida, remaining, rows } = await setup();
    await repo.purgeMonth(month.id);
    const january = await repo.openMonth(202701);
    expect(january.carry_over).toBe(910);

    const [part] = await repo.listDebtPayments();
    await repo.repayCover(part!.id, '2027-01-05', comida);
    expect(await remaining()).toBe(100);
    expect((await rows())[1]!.resto).toBe(910);
    await repo.undoRepayCover(part!.id);
    expect(await remaining()).toBe(130);
  });

  it('un ingreso «Me lo ha pagado» de un mes borrado se conserva con su ajuste', async () => {
    let now = JAN_1;
    const base = await setup();
    const backup = JSON.stringify(await base.repo.exportAll());
    const repo = new MemoryRepo({
      now: () => now,
      storage: { getItem: () => backup, setItem: () => undefined },
    });
    const january = await repo.openMonth(202701);
    const [part] = await repo.listDebtPayments();
    await repo.repayCover(part!.id, '2027-01-05', base.comida);
    await repo.saveMonth(january.id, { closed: true });
    now = new Date(2027, 1, 1);
    const payments = await repo.listDebtPayments();
    await repo.purgeMonth(january.id);
    expect(await repo.listDebtPayments()).toEqual(payments);
    const left = (await repo.exportAll()).movements.filter((m) => m.month_id === january.id);
    expect(left.map((m) => m.amount).sort((a, b) => a - b)).toEqual([-30, 30]);
  });

  it('P7: se conservan el marcador del banco y lo cobrado después', async () => {
    const { repo, month, super_, viaje, concepts } = await setup();
    await repo.setCheckpoint(super_);
    const before = (await repo.listCleared()).filter((m) => m.concept !== 'Alquiler');
    await repo.purgeMonth(month.id);
    expect((await repo.getSettings()).bank_checkpoint_id).toBe(super_);
    expect(await repo.listCleared()).toEqual(before);
    expect(await concepts()).toEqual(['Carlos (su parte)', 'Cena', 'Hotel', 'Súper']);
    expect((await repo.listCategories()).some((c) => c.id === viaje)).toBe(true);
    expect(groupPendingByMonth(await repo.listPending(), await repo.listMonths()).count).toBe(0);
  });

  it('P8: ni dos veces ni reabrir', async () => {
    const { repo, month } = await setup();
    await repo.purgeMonth(month.id);
    await expect(repo.purgeMonth(month.id)).rejects.toThrow('ya están borrados');
    await expect(repo.saveMonth(month.id, { closed: false })).rejects.toThrow(
      'no se puede reabrir',
    );
  });

  it('pagar una deuda con una hucha no puede empezar en un mes borrado', async () => {
    const { repo, month, jarId } = await setup();
    await repo.purgeMonth(month.id);
    const debt = await repo.saveDebt({
      name: 'César',
      direction: 'debo',
      total: 50,
      category_id: null,
      note: '',
      closed: false,
      sort: 1,
    });
    await expect(repo.linkDebtJar(debt, jarId, YM)).rejects.toThrow('primera cuota posterior');
    await repo.linkDebtJar(debt, jarId, 202701);
    expect((await repo.listDebts()).find((d) => d.id === debt)?.recurring_id).toBe(jarId);
  });
});
