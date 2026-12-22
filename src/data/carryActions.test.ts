// Arrastrar un previsto al próximo mes (spec 03), con MemoryRepo. Diciembre 2026 → enero 2027.
import { expect, it } from 'vitest';
import { carryMovement, loadCarryTarget } from './carryActions';
import { MemoryRepo } from './MemoryRepo';
import type { MovementInput } from './Repo';

async function setup() {
  const repo = new MemoryRepo();
  await repo.seedFromExcel();
  const dic = await repo.openMonth(202612);
  const cats = await repo.listCategories();
  const id = (name: string) => cats.find((c) => c.name === name)?.id ?? '';
  const add = (over: Partial<MovementInput> = {}) =>
    repo.saveMovement({
      month_id: dic.id,
      category_id: id('Comida'),
      date: '2026-12-20',
      amount: 25.5,
      concept: 'Compra',
      status: 'previsto',
      recurring_id: null,
      ...over,
    });
  return { repo, dic, id, add };
}

it('sin el próximo mes abierto, o cerrado, no se puede', async () => {
  const { repo, dic, add } = await setup();
  const m = await add();
  expect(await loadCarryTarget(repo, 202612)).toBeNull();
  await expect(carryMovement(repo, dic, m)).rejects.toThrow('El próximo mes no está abierto.');
  const ene = await repo.openMonth(202701);
  await repo.saveMonth(ene.id, { closed: true });
  await expect(carryMovement(repo, dic, m)).rejects.toThrow('El próximo mes no está abierto.');
});

it('gasto e ingreso: salen de diciembre y entran en enero en su categoría; el resto cuadra', async () => {
  const { repo, dic, id, add } = await setup();
  const gasto = await add();
  const ingreso = await add({ amount: -8, concept: 'Devolución' });
  await repo.setPayGroup([gasto, ingreso], 'Súper');
  const ene = await repo.openMonth(202701);
  const dic0 = (await repo.monthData(dic)).summary.real.resto;
  const ene0 = (await repo.monthData(ene)).summary.real.resto;

  await carryMovement(repo, dic, gasto);
  await carryMovement(repo, dic, ingreso);

  const d = await repo.monthData(dic);
  const e = await repo.monthData(ene);
  expect(d.movements.some((m) => m.id === gasto || m.id === ingreso)).toBe(false);
  expect(e.movements.find((m) => m.id === gasto)).toMatchObject({
    category_id: id('Comida'),
    amount: 25.5,
    concept: 'Compra Mes pasado',
    date: '2027-01-01',
    status: 'previsto',
    pay_group: null,
    sort: 0,
  });
  expect(e.movements.find((m) => m.id === ingreso)).toMatchObject({
    amount: -8,
    concept: 'Devolución Mes pasado',
    sort: 1,
  });
  expect(d.summary.real.resto).toBeCloseTo(dic0 + 17.5, 2);
  expect(e.summary.real.resto).toBeCloseTo(ene0 - 17.5, 2);
});

it('una categoría solo de diciembre pasa a Ajustes', async () => {
  const { repo, dic, id, add } = await setup();
  const viaje = await repo.saveCategory({
    name: 'Viaje',
    grp: 'opcional',
    budget: 150,
    pool: null,
    external: false,
    active: true,
    sort: 99,
    month_id: dic.id,
  });
  const m = await add({ category_id: viaje, concept: 'Hotel' });
  await repo.openMonth(202701);
  await carryMovement(repo, dic, m);
  expect(await repo.getMovement(m)).toMatchObject({
    category_id: id('Ajustes'),
    concept: 'Hotel Mes pasado',
  });
});

it('un cobrado no se arrastra; una hucha conserva su recurrente', async () => {
  const { repo, dic, add } = await setup();
  const ene = await repo.openMonth(202701);
  await expect(carryMovement(repo, dic, await add({ status: 'cobrado' }))).rejects.toThrow(
    'Solo se puede arrastrar un previsto.',
  );
  const hucha = (await repo.monthData(dic)).movements.find((m) =>
    m.concept.startsWith('Hucha vacuna Quasi'),
  );
  if (!hucha) throw new Error('falta la hucha');
  await carryMovement(repo, dic, hucha.id);
  expect(await repo.getMovement(hucha.id)).toMatchObject({
    month_id: ene.id,
    recurring_id: hucha.recurring_id,
    concept: 'Hucha vacuna Quasi (12/12) Mes pasado',
  });
});

it('un abono conserva su enlace y sigue pendiente', async () => {
  const { repo, dic, id, add } = await setup();
  const debt = await repo.saveDebt({
    name: 'Carlos',
    direction: 'me_deben',
    total: 300,
    category_id: id('Ajustes'),
    note: '',
    closed: false,
    sort: 0,
  });
  const p = await repo.saveDebtPayment({
    debt_id: debt,
    ym: 202612,
    amount: 50,
    status: 'pendiente',
    concept: '',
  });
  const m = await add({ category_id: id('Ajustes'), amount: -50, debt_payment_id: p });
  await repo.openMonth(202701);
  await carryMovement(repo, dic, m);
  expect((await repo.getMovement(m))?.debt_payment_id).toBe(p);
  expect(await repo.listDebtPayments()).toMatchObject([{ id: p, amount: 50, status: 'pendiente' }]);
});

it('pago por otra persona: su parte va con el gasto; si ya está pagada, no se puede', async () => {
  const { repo, dic, id, add } = await setup();
  const debt = await repo.saveDebt({
    name: 'Ana',
    direction: 'me_deben',
    total: 0,
    category_id: null,
    note: '',
    closed: false,
    sort: 0,
  });
  const g = await add({ amount: 60, concept: 'Cena' });
  const g2 = await add({ amount: 40, concept: 'Cine' });
  await repo.setMovementCovers(g, [{ debt_id: debt, amount: 30 }]);
  await repo.setMovementCovers(g2, [{ debt_id: debt, amount: 10 }]);
  const ene = await repo.openMonth(202701);
  await carryMovement(repo, dic, g);
  const k = (await repo.monthData(ene)).movements.find((m) => m.covers_movement_id === g);
  expect(k).toMatchObject({ amount: -30, category_id: id('Comida'), date: '2027-01-01' });
  const payments = await repo.listDebtPayments();
  expect(payments.find((p) => p.id === k?.debt_payment_id)).toMatchObject({
    ym: 202701,
    amount: -30,
    concept: 'Cena Mes pasado',
  });

  const a2 = payments.find((p) => p.amount === -10)?.id ?? '';
  await repo.repayCover(a2, '2026-12-21', null);
  await expect(carryMovement(repo, dic, g2)).rejects.toThrow('ya te pagó su parte');
});
