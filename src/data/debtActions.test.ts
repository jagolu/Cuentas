// Acciones de la pantalla Atrasos sobre MemoryRepo (spec 07 §5 y §6).
import { describe, expect, it } from 'vitest';
import {
  addPaymentsToMonth,
  createDebt,
  deletePayment,
  deleteSettledDebt,
  forgivePayment,
  linkedPrevisto,
  markPaymentPaid,
  noPayment,
  updatePayment,
} from './debtActions';
import { MemoryRepo } from './MemoryRepo';

/** Carlos me debe 100 en "Ajustes": pendientes de 50 en 202701 y 202702; enero abierto. */
async function setup() {
  const repo = new MemoryRepo();
  const cat = await repo.saveCategory({
    name: 'Ajustes',
    grp: 'fijo',
    budget: 0,
    pool: null,
    external: false,
    sort: 1,
    active: true,
  });
  const { id: debtId } = await createDebt(
    repo,
    { name: 'Carlos', direction: 'me_deben', total: 100, category_id: cat, note: '' },
    [
      { ym: 202701, amount: 50, status: 'pendiente', concept: '' },
      { ym: 202702, amount: 50, status: 'pendiente', concept: '' },
    ],
  );
  const month = await repo.openMonth(202701);
  const debt = (await repo.listDebts())[0]!;
  const payments = await repo.listDebtPayments();
  const p1 = payments[0]!;
  const p2 = payments[1]!;
  const linked = async () => (await repo.listDebtMovements())[0];
  const payment = async (id: string) => (await repo.listDebtPayments()).find((p) => p.id === id);
  return { repo, debt, debtId, month, p1, p2, linked, payment };
}

describe('createDebt', () => {
  it('"Debo" con hucha: la enlaza al crearla (G1)', async () => {
    const repo = new MemoryRepo();
    const cat = await repo.saveCategory({
      name: 'Huchas',
      grp: 'fijo',
      budget: 0,
      pool: null,
      external: false,
      sort: 0,
      active: true,
    });
    const jar = await repo.saveRecurring({
      category_id: cat,
      concept: 'Préstamo César',
      amount: 25,
      installments: 10,
      start_ym: 202701,
      initial_status: 'previsto',
      jar_group: null,
      deferred: false,
      initial_balance: 0,
      active: true,
      sort: 0,
    });
    const fields = {
      name: 'César',
      direction: 'debo' as const,
      total: 250,
      category_id: null,
      note: '',
    };
    const { id } = await createDebt(repo, fields, [], { recurringId: jar, firstYm: 202701 });
    expect((await repo.listDebts())[0]).toMatchObject({ id, recurring_id: jar });
    expect(await repo.listDebtPayments()).toHaveLength(10);

    // Si el enlace falla (la hucha ya paga a César), la deuda nueva no se queda.
    await expect(
      createDebt(repo, { ...fields, name: 'Otra' }, [], { recurringId: jar, firstYm: 202701 }),
    ).rejects.toThrow('Esa hucha ya paga la deuda «César».');
    expect((await repo.listDebts()).map((d) => d.name)).toEqual(['César']);
  });

  it('guarda la deuda al final (sort) y sus abonos planificados', async () => {
    const repo = new MemoryRepo();
    await createDebt(
      repo,
      { name: 'Ana', direction: 'me_deben', total: 56, category_id: null, note: '' },
      [],
    );
    const { id, paymentIds } = await createDebt(
      repo,
      { name: 'Base', direction: 'me_deben', total: 20, category_id: null, note: '' },
      [
        { ym: 202601, amount: 10, status: 'pendiente', concept: '' },
        { ym: 202602, amount: 10, status: 'pendiente', concept: '' },
      ],
    );
    const debts = await repo.listDebts();
    expect(debts.map((d) => [d.name, d.sort, d.closed])).toEqual([
      ['Ana', 0, false],
      ['Base', 1, false],
    ]);
    expect(paymentIds).toHaveLength(2);
    expect((await repo.listDebtPayments()).every((p) => p.debt_id === id)).toBe(true);
  });
});

describe('linkedPrevisto', () => {
  it('encuentra el previsto enlazado al abono y no un cobrado', async () => {
    const { repo, p1, linked } = await setup();
    const movs = await repo.listDebtMovements();
    expect(linkedPrevisto(movs, p1.id)?.id).toBe((await linked())?.id);
    await repo.saveMovement({ ...(await linked())!, status: 'cobrado' });
    expect(linkedPrevisto(await repo.listDebtMovements(), p1.id)).toBeUndefined();
  });
});

describe('markPaymentPaid: botón "Pagado"', () => {
  it('con previsto enlazado: el previsto pasa a cobrado y el abono a pagado', async () => {
    const { repo, debt, p1, linked, payment } = await setup();
    const out = await markPaymentPaid(repo, debt, p1, 50, await linked());
    expect(out).toBe('done');
    expect(await linked()).toMatchObject({ status: 'cobrado', amount: -50 });
    expect(await payment(p1.id)).toMatchObject({ status: 'pagado', amount: 50 });
  });

  it('con previsto enlazado: si hoy cae en su mes, la fecha pasa a hoy', async () => {
    const { repo, debt, p1, linked } = await setup();
    const before = (await linked())!;
    expect(before.date.slice(0, 7)).toBe('2027-01');
    await markPaymentPaid(repo, debt, p1, 50, before, new Date(2027, 0, 17));
    expect(await linked()).toMatchObject({ status: 'cobrado', date: '2027-01-17' });
  });

  it('con previsto enlazado: cobrado antes de que empiece su mes, la fecha pasa a hoy', async () => {
    const { repo, debt, p1, linked } = await setup();
    await markPaymentPaid(repo, debt, p1, 50, (await linked())!, new Date(2026, 11, 24));
    expect((await linked())!.date).toBe('2026-12-24');
  });

  it('con previsto enlazado: si su mes ya ha pasado, conserva su fecha', async () => {
    const { repo, debt, p1, linked } = await setup();
    const before = (await linked())!;
    await markPaymentPaid(repo, debt, p1, 50, before, new Date(2027, 1, 3));
    expect((await linked())!.date).toBe(before.date);
  });

  it('sin previsto y por lo planificado: abono pagado', async () => {
    const { repo, debt, p2, payment } = await setup();
    expect(await markPaymentPaid(repo, debt, p2, 50, undefined)).toBe('done');
    expect(await payment(p2.id)).toMatchObject({ status: 'pagado', amount: 50 });
  });

  it('pagó de más (70 de 50): pagado y el exceso sale del siguiente (50 → 30)', async () => {
    const { repo, debt, p1, p2, payment } = await setup();
    expect(await markPaymentPaid(repo, debt, p1, 70, undefined)).toBe('done');
    expect(await payment(p1.id)).toMatchObject({ status: 'pagado', amount: 70 });
    expect(await payment(p2.id)).toMatchObject({ status: 'pendiente', amount: 30 });
  });

  it('pagó de menos: no toca el abono y pide replanificar (E2 con previsto cobrado −30)', async () => {
    const { repo, debt, p1, linked, payment } = await setup();
    expect(await markPaymentPaid(repo, debt, p1, 30, await linked())).toBe('replan');
    expect(await linked()).toMatchObject({ status: 'cobrado', amount: -30 });
    expect(await payment(p1.id)).toMatchObject({ status: 'pendiente', amount: 50 });
  });
});

describe('noPayment: "No ha pagado"', () => {
  it('tras replanificar con 0, borra el previsto enlazado (no va a llegar)', async () => {
    const { repo, p1, linked, month } = await setup();
    await repo.replanDebtPayment(p1.id, 0, 'extra');
    await noPayment(repo, await linked());
    expect((await repo.monthData(month)).movements).toEqual([]);
  });
});

describe('forgivePayment: "Perdonar"', () => {
  it('pasa a perdonado y borra su previsto', async () => {
    const { repo, p1, linked, payment, month } = await setup();
    await forgivePayment(repo, p1, await linked());
    expect(await payment(p1.id)).toMatchObject({ status: 'perdonado', amount: 50 });
    expect((await repo.monthData(month)).movements).toEqual([]);
  });
});

describe('deletePayment: "Borrar"', () => {
  it('borrando también el previsto', async () => {
    const { repo, p1, linked, month } = await setup();
    await deletePayment(repo, p1, await linked(), true);
    expect((await repo.listDebtPayments()).map((p) => p.id)).not.toContain(p1.id);
    expect((await repo.monthData(month)).movements).toEqual([]);
  });
  it('dejando el previsto en su mes (sin enlace)', async () => {
    const { repo, p1, linked, month } = await setup();
    await deletePayment(repo, p1, await linked(), false);
    const [m] = (await repo.monthData(month)).movements;
    expect(m).toMatchObject({ amount: -50, debt_payment_id: null });
  });
});

describe('deleteSettledDebt: "Borrar" la deuda', () => {
  it('con resto 100 y abonos pendientes no se borra nada', async () => {
    const { repo, debt, month } = await setup();
    const before = await repo.monthData(month);
    await expect(deleteSettledDebt(repo, debt, await repo.listDebtPayments())).rejects.toThrow(
      'Solo se puede borrar una deuda con resto 0 y sin abonos pendientes.',
    );
    expect(await repo.listDebts()).toHaveLength(1);
    expect(await repo.listDebtPayments()).toHaveLength(2);
    expect(await repo.monthData(month)).toEqual(before);
  });

  it('saldada: sale de Atrasos y el mes se queda igual (el cobrado −50, sin enlace)', async () => {
    const { repo, debt, p1, p2, linked, month } = await setup();
    await markPaymentPaid(repo, debt, p1, 50, await linked());
    await markPaymentPaid(repo, debt, p2, 50, undefined);
    const before = await repo.monthData(month);
    await deleteSettledDebt(repo, debt, await repo.listDebtPayments());
    expect(await repo.listDebts()).toEqual([]);
    expect(await repo.listDebtPayments()).toEqual([]);
    const after = await repo.monthData(month);
    expect(after.summary).toEqual(before.summary);
    expect(after.movements).toEqual(before.movements.map((m) => ({ ...m, debt_payment_id: null })));
    expect(after.movements).toEqual([expect.objectContaining({ amount: -50, status: 'cobrado' })]);
  });
});

describe('updatePayment: "Editar"', () => {
  it('cambia el importe del abono y el de su previsto (50 → 40)', async () => {
    const { repo, debt, p1, linked, payment } = await setup();
    await updatePayment(repo, debt, p1, { ym: 202701, amount: 40, concept: '' }, await linked());
    expect(await payment(p1.id)).toMatchObject({ amount: 40, status: 'pendiente' });
    expect(await linked()).toMatchObject({ amount: -40, status: 'previsto' });
  });
  it('el concepto nuevo también pasa al previsto', async () => {
    const { repo, debt, p1, linked } = await setup();
    await updatePayment(
      repo,
      debt,
      p1,
      { ym: 202701, amount: 50, concept: 'Bizum' },
      await linked(),
    );
    expect((await linked())?.concept).toBe('Bizum');
  });
  it('si cambia de mes, el previsto del mes viejo se borra', async () => {
    const { repo, debt, p1, linked, payment, month } = await setup();
    await updatePayment(repo, debt, p1, { ym: 202703, amount: 50, concept: '' }, await linked());
    expect(await payment(p1.id)).toMatchObject({ ym: 202703 });
    expect((await repo.monthData(month)).movements).toEqual([]);
  });
  it('con una cuota de hucha (spec 07 §9): conserva su concepto y, si cambia de mes, solo pierde el enlace', async () => {
    const repo = new MemoryRepo();
    const cat = await repo.saveCategory({
      name: 'Huchas',
      grp: 'fijo',
      budget: 0,
      pool: null,
      external: false,
      sort: 0,
      active: true,
    });
    const jar = await repo.saveRecurring({
      category_id: cat,
      concept: 'Préstamo César',
      amount: 25,
      installments: 10,
      start_ym: 202701,
      initial_status: 'previsto',
      jar_group: null,
      deferred: false,
      initial_balance: 0,
      active: true,
      sort: 0,
    });
    const { id } = await createDebt(
      repo,
      { name: 'César', direction: 'debo', total: 250, category_id: null, note: '' },
      [],
      { recurringId: jar, firstYm: 202701 },
    );
    await repo.openMonth(202701);
    const debt = (await repo.listDebts()).find((d) => d.id === id)!;
    const first = (await repo.listDebtPayments())[0]!;
    const quota = async () => (await repo.listRecurringMovements(jar))[0]!;

    await updatePayment(repo, debt, first, { ym: 202701, amount: 20, concept: '' }, await quota());
    expect(await quota()).toMatchObject({
      amount: 20,
      concept: 'Préstamo César (1/10)',
      debt_payment_id: first.id,
    });

    const edited = (await repo.listDebtPayments())[0]!;
    await updatePayment(repo, debt, edited, { ym: 202703, amount: 20, concept: '' }, await quota());
    expect(await quota()).toMatchObject({
      concept: 'Préstamo César (1/10)',
      debt_payment_id: null,
    });
  });
});

describe('addPaymentsToMonth: "Añadir al mes" para todos', () => {
  it('crea un previsto por abono en su mes', async () => {
    const { repo, debt, p1, p2, linked } = await setup();
    await repo.deleteMovement((await linked())!.id);
    const feb = await repo.openMonth(202702);
    // Abrir febrero ya añade p2: lo quitamos para probar los dos a la vez.
    await repo.deleteMovement((await repo.monthData(feb)).movements[0]!.id);
    const months = await repo.listMonths();
    const byYm = new Map(months.map((m) => [m.ym, m]));
    const n = await addPaymentsToMonth(repo, debt, [
      { payment: p1, month: byYm.get(202701)! },
      { payment: p2, month: byYm.get(202702)! },
    ]);
    expect(n).toBe(2);
    const movs = await repo.listDebtMovements();
    expect(movs.map((m) => [m.debt_payment_id, m.amount, m.status]).sort()).toEqual(
      [
        [p1.id, -50, 'previsto'],
        [p2.id, -50, 'previsto'],
      ].sort(),
    );
  });
});
