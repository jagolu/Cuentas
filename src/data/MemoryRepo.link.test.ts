// Enlazar un pago ya hecho en MemoryRepo (spec 07 §11.5, casos H1–H9). ym = 202612.
import { describe, expect, it } from 'vitest';
import { debtSummary, debtSyncFor, jarBalances } from '../domain';
import type { PaymentLink } from '../domain';
import { saveMovementWithLinks } from './linkActions';
import { MemoryRepo } from './MemoryRepo';
import type { MovementInput } from './Repo';

const YM = 202612;
const noCover = { next: [], saved: [] };

/** Seed + 202612 abierto + César `debo` 250 con pendientes de 50 en 202611 y 202612. */
async function setup() {
  const repo = new MemoryRepo();
  await repo.seedFromExcel();
  const month = await repo.openMonth(YM);
  const categories = await repo.listCategories();
  const cat = categories.find((c) => c.active)?.id ?? '';
  const cesar = await repo.saveDebt({
    name: 'César',
    direction: 'debo',
    total: 250,
    category_id: null,
    note: '',
    closed: false,
    sort: 0,
  });
  const nov = await repo.saveDebtPayment({
    debt_id: cesar,
    ym: 202611,
    amount: 50,
    status: 'pendiente',
    concept: '',
  });
  const dic = await repo.saveDebtPayment({
    debt_id: cesar,
    ym: 202612,
    amount: 50,
    status: 'pendiente',
    concept: '',
  });
  const expense = (amount: number, concept = 'Transferencia César'): MovementInput => ({
    month_id: month.id,
    category_id: cat,
    date: '2026-12-05',
    amount,
    concept,
    status: 'cobrado',
    recurring_id: null,
  });
  const save = (input: MovementInput, next: PaymentLink | null, saved: PaymentLink | null = null) =>
    saveMovementWithLinks(repo, input, noCover, { next, saved });
  const state = async () => {
    const [debts, payments, movements] = await Promise.all([
      repo.listDebts(),
      repo.listDebtPayments(),
      repo.monthData(month).then((d) => d.movements),
    ]);
    const debt = debts.find((d) => d.id === cesar);
    return {
      payment: (id: string) => payments.find((p) => p.id === id),
      summary: debt && debtSummary(debt, payments, YM),
      movement: (id: string) => movements.find((m) => m.id === id),
    };
  };
  return { repo, month, cat, cesar, nov, dic, expense, save, state };
}

describe('enlazar con un abono', () => {
  it('H1: 50 cobrado al abono atrasado de noviembre → pagado, sigue en noviembre, resto 200', async () => {
    const { nov, expense, save, state } = await setup();
    const id = await save(expense(50), { kind: 'abono', paymentId: nov });
    const s = await state();
    expect(s.movement(id)?.debt_payment_id).toBe(nov);
    expect(s.payment(nov)).toMatchObject({ status: 'pagado', amount: 50, ym: 202611 });
    expect(s.summary?.remaining).toBe(200);
    expect(s.summary?.overdue).toBe(0);
  });

  it('H2: 30 → sigue pendiente y toca replanificar los 20 que faltan', async () => {
    const { repo, nov, expense, save, state } = await setup();
    const id = await save(expense(30), { kind: 'abono', paymentId: nov });
    const s = await state();
    expect(s.payment(nov)?.status).toBe('pendiente');
    const movement = await repo.getMovement(id);
    const debts = await repo.listDebts();
    expect(debtSyncFor(movement!, s.payment(nov), debts[0])).toEqual({
      kind: 'short',
      paymentId: nov,
      paid: 30,
      planned: 50,
    });
  });

  it('H3: 70 → pagado 70 y el de diciembre baja a 30; resto 180', async () => {
    const { nov, dic, expense, save, state } = await setup();
    await save(expense(70), { kind: 'abono', paymentId: nov });
    const s = await state();
    expect(s.payment(nov)).toMatchObject({ status: 'pagado', amount: 70 });
    expect(s.payment(dic)).toMatchObject({ status: 'pendiente', amount: 30 });
    expect(s.summary?.remaining).toBe(180);
  });

  it('H6: "Quitar enlace" → el gasto se queda y el abono vuelve a pendiente; resto 250', async () => {
    const { nov, expense, save, state } = await setup();
    const link: PaymentLink = { kind: 'abono', paymentId: nov };
    const id = await save(expense(50), link);
    await save({ ...expense(50), id }, null, link);
    const s = await state();
    expect(s.movement(id)).toMatchObject({ debt_payment_id: null, amount: 50, status: 'cobrado' });
    expect(s.payment(nov)).toMatchObject({ status: 'pendiente', amount: 50 });
    expect(s.summary?.remaining).toBe(250);
  });

  it('cambiar a otro abono: el nuevo se paga y el anterior vuelve a pendiente', async () => {
    const { nov, dic, expense, save, state } = await setup();
    const link: PaymentLink = { kind: 'abono', paymentId: nov };
    const id = await save(expense(50), link);
    await save({ ...expense(50), id }, { kind: 'abono', paymentId: dic }, link);
    const s = await state();
    expect(s.movement(id)?.debt_payment_id).toBe(dic);
    expect(s.payment(nov)?.status).toBe('pendiente');
    expect(s.payment(dic)?.status).toBe('pagado');
  });
});

describe('aportación extra a una hucha', () => {
  async function withJar() {
    const ctx = await setup();
    const viaje = await ctx.repo.saveRecurring({
      category_id: ctx.cat,
      concept: 'Viaje',
      amount: 25,
      installments: 10,
      start_ym: 202701,
      initial_status: 'previsto',
      jar_group: null,
      deferred: false,
      initial_balance: 0,
      active: true,
      sort: 99,
    });
    return { ...ctx, viaje };
  }

  it('H7: solo enlaza; los cálculos del mes son los de un gasto normal', async () => {
    const { repo, month, cat, viaje, expense, save, state } = await withJar();
    const before = (await repo.monthData(month)).summary.rows.find((r) => r.id === cat)?.spent ?? 0;
    const id = await save(expense(30, 'Extra viaje'), { kind: 'hucha', jarId: viaje });
    const s = await state();
    expect(s.movement(id)).toMatchObject({
      extra_jar_id: viaje,
      debt_payment_id: null,
      recurring_id: null,
    });
    const after = (await repo.monthData(month)).summary.rows.find((r) => r.id === cat)?.spent ?? 0;
    expect(after).toBeCloseTo(before + 30, 2);
    // Editar el gasto sin tocar el bloque conserva el enlace.
    await repo.saveMovement({ ...expense(35, 'Extra viaje'), id });
    expect((await repo.getMovement(id))?.extra_jar_id).toBe(viaje);
  });

  it('H7 + saldo (spec 01 §7): la aportación extra suma al saldo de la hucha', async () => {
    const { repo, viaje, expense, save } = await withJar();
    const balance = async () => {
      const [recurring, movements, debts] = await Promise.all([
        repo.listRecurring(),
        repo.listJarMovements(),
        repo.listDebts(),
      ]);
      return jarBalances(recurring, movements, debts, YM).get(viaje);
    };
    expect(await balance()).toBe(0);
    const link: PaymentLink = { kind: 'hucha', jarId: viaje };
    const id = await save(expense(30, 'Extra viaje'), link);
    expect((await repo.listJarMovements()).find((m) => m.extra_jar_id === viaje)?.ym).toBe(YM);
    expect(await balance()).toBe(30);
    // Quitar el enlace la saca del saldo.
    await save({ ...expense(30, 'Extra viaje'), id }, null, link);
    expect(await balance()).toBe(0);
  });

  it('quitar el enlace', async () => {
    const { repo, viaje, expense, save } = await withJar();
    const link: PaymentLink = { kind: 'hucha', jarId: viaje };
    const id = await save(expense(30), link);
    await save({ ...expense(30), id }, null, link);
    expect((await repo.getMovement(id))?.extra_jar_id).toBeNull();
  });

  it('H9: borrar la hucha deja el gasto sin enlace', async () => {
    const { repo, viaje, expense, save } = await withJar();
    const id = await save(expense(30), { kind: 'hucha', jarId: viaje });
    await repo.deleteRecurring(viaje);
    expect(await repo.getMovement(id)).toMatchObject({ amount: 30, extra_jar_id: null });
  });

  it('una hucha que no existe no se guarda', async () => {
    const { repo, expense } = await withJar();
    await expect(repo.saveMovement({ ...expense(30), extra_jar_id: 'nada' })).rejects.toThrow(
      'No existe la hucha nada.',
    );
  });
});
