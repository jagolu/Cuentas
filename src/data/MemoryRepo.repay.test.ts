// «Me lo ha pagado» en MemoryRepo (spec 07 §8.8–§8.9, casos R1–R12).
import { describe, expect, it } from 'vitest';
import { debtSummary, groupMonthMovements } from '../domain';
import type { Month } from '../domain';
import { MemoryRepo } from './MemoryRepo';
import type { DebtInput } from './Repo';

const debt = (name: string, total: number): DebtInput => ({
  name,
  direction: 'me_deben',
  total,
  category_id: null,
  note: '',
  closed: false,
  sort: 0,
});

/**
 * Seed + 202612 y 202701 abiertos + Carlos (B1: resto 270). Gasto "Cena" 100 cobrado del 05/12 en
 * "Comer fuera / basura" con Carlos 50: K −50 interno y A −50 pagado.
 */
async function setup() {
  const repo = new MemoryRepo();
  await repo.seedFromExcel();
  const dic = await repo.openMonth(202612);
  const ene = await repo.openMonth(202701);
  const categories = await repo.listCategories();
  const fuera = categories.find((c) => c.name === 'Comer fuera / basura')?.id ?? '';
  const otros = categories.find((c) => c.name === 'Javi otros')?.id ?? '';

  const carlos = await repo.saveDebt(debt('Carlos', 600));
  const b1: [number, number, 'pagado' | 'perdonado' | 'pendiente'][] = [
    [202512, 20, 'pagado'],
    [202601, 300, 'perdonado'],
    [202602, 40, 'pagado'],
    [202607, -30, 'pagado'],
    [202706, 270, 'pendiente'],
  ];
  for (const [ym, amount, status] of b1) {
    await repo.saveDebtPayment({ debt_id: carlos, ym, amount, status, concept: '' });
  }
  const g = {
    month_id: dic.id,
    category_id: fuera,
    date: '2026-12-05',
    amount: 100,
    concept: 'Cena',
    status: 'cobrado' as const,
    recurring_id: null,
  };
  const cena = await repo.saveMovement(g);
  await repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 50 }]);

  const state = async (month: Month = dic) => {
    const [data, debts, payments] = await Promise.all([
      repo.monthData(month),
      repo.listDebts(),
      repo.listDebtPayments(),
    ]);
    const carlosDebt = debts.find((d) => d.id === carlos);
    const k = data.movements.find((m) => m.covers_movement_id === cena);
    return {
      data,
      movements: data.movements,
      k,
      a: payments.find((p) => p.id === k?.debt_payment_id),
      r: payments.find((p) => p.repays_payment_id !== undefined),
      payments,
      row: (id: string) => data.summary.rows.find((r) => r.id === id),
      carlos: carlosDebt && debtSummary(carlosDebt, payments, 202612),
    };
  };
  const aId = async () => (await state()).a?.id ?? '';
  return { repo, dic, ene, fuera, otros, carlos, cena, g, state, aId };
}

describe('R1–R5: en el mismo mes', () => {
  it('R1: la compensación pasa a cobrada y la deuda vuelve a 270; el mes no cambia', async () => {
    const { repo, fuera, state, aId } = await setup();
    const before = await state();
    expect(before.carlos?.remaining).toBe(320);
    expect(before.row(fuera)?.spent).toBe(50);

    await repo.repayCover(await aId(), '2026-12-21', null);

    const s = await state();
    expect(s.k).toMatchObject({ amount: -50, status: 'cobrado', date: '2026-12-21' });
    expect(s.k?.cleared_at).not.toBe(null);
    expect(s.r).toMatchObject({
      ym: 202612,
      amount: 50,
      status: 'pagado',
      concept: 'Cena',
      repays_payment_id: s.a?.id,
    });
    expect(s.carlos?.remaining).toBe(270);
    expect(s.row(fuera)?.spent).toBe(50);
    expect(s.data.summary.real).toEqual(before.data.summary.real);
    // Sale en Banco como cobrado.
    expect((await repo.listCleared()).some((m) => m.id === s.k?.id)).toBe(true);
  });

  it('R2: sin esta función, un ingreso aparte deja el mes con 50 € de más', async () => {
    const { repo, dic, fuera, state } = await setup();
    await repo.saveMovement({
      month_id: dic.id,
      category_id: fuera,
      date: '2026-12-21',
      amount: -50,
      concept: 'Carlos me paga',
      status: 'cobrado',
      recurring_id: null,
    });
    expect((await state()).row(fuera)?.spent).toBe(0);
  });

  it('R3: Deshacer devuelve la compensación a interna con la fecha del gasto', async () => {
    const { repo, state, aId } = await setup();
    const a = await aId();
    await repo.repayCover(a, '2026-12-21', null);
    await repo.undoRepayCover(a);
    const s = await state();
    expect(s.k).toMatchObject({ status: 'interno', date: '2026-12-05', cleared_at: null });
    expect(s.r).toBeUndefined();
    expect(s.carlos?.remaining).toBe(320);

    // También desde R.
    await repo.repayCover(a, '2026-12-21', null);
    await repo.undoRepayCover((await state()).r?.id ?? '');
    expect((await state()).carlos?.remaining).toBe(320);
  });

  it('R4: con la parte pagada no se borra G, ni se quita a Carlos, ni cambia su parte, ni se borra A', async () => {
    const { repo, carlos, cena, g, state, aId } = await setup();
    const a = await aId();
    await repo.repayCover(a, '2026-12-21', null);
    const lock = 'Carlos ya te pagó su parte: deshaz antes «Me lo ha pagado».';
    await expect(repo.deleteMovement(cena)).rejects.toThrow(lock);
    await expect(repo.setMovementCovers(cena, [])).rejects.toThrow(lock);
    await expect(repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 30 }])).rejects.toThrow(
      lock,
    );
    await expect(repo.deleteDebtPayment(a)).rejects.toThrow(lock);
    await expect(repo.deleteDebtPayment((await state()).r?.id ?? '')).rejects.toThrow(
      /usa «Deshacer»/,
    );
    // Lo demás del gasto sí cambia, y volver a aplicar la misma parte también vale.
    await repo.saveMovement({ ...g, id: cena, amount: 120, concept: 'Cena larga' });
    await repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 50 }]);
    expect((await state()).carlos?.remaining).toBe(270);
  });

  it('R5: K ya no sigue la fecha de G, pero sí su categoría', async () => {
    const { repo, otros, cena, g, state, aId } = await setup();
    await repo.repayCover(await aId(), '2026-12-21', null);
    await repo.saveMovement({ ...g, id: cena, date: '2026-12-10' });
    expect((await state()).k?.date).toBe('2026-12-21');
    await repo.saveMovement({ ...g, id: cena, date: '2026-12-10', category_id: otros });
    expect((await state()).k).toMatchObject({ category_id: otros, date: '2026-12-21' });
  });
});

describe('R6–R10: en un mes posterior', () => {
  it('R6: con diciembre cerrado, enero recibe I −50 y J +50 que suman 0', async () => {
    const { repo, dic, ene, fuera, state, aId } = await setup();
    await repo.saveMonth(dic.id, { closed: true });
    const dicBefore = await state();
    const eneBefore = await state(ene);

    await repo.repayCover(await aId(), '2027-01-05', fuera);

    const d = await state();
    expect(d.k).toMatchObject({ status: 'interno', date: '2026-12-05' });
    expect(d.data.summary).toEqual(dicBefore.data.summary);

    const e = await state(ene);
    const i = e.movements.find((m) => m.debt_payment_id === d.r?.id);
    const j = e.movements.find((m) => m.offsets_movement_id === i?.id);
    expect(i).toMatchObject({
      category_id: fuera,
      date: '2027-01-05',
      amount: -50,
      status: 'cobrado',
      concept: 'Carlos (devuelve su parte)',
      pay_group: 'Cena · Carlos te lo pagó',
    });
    expect(j).toMatchObject({
      category_id: fuera,
      date: '2027-01-05',
      amount: 50,
      status: 'interno',
      concept: 'Ya contado en diciembre 2026',
      pay_group: 'Cena · Carlos te lo pagó',
    });
    const items = groupMonthMovements(
      e.movements.filter((m) => m.category_id === fuera),
      new Map(),
    );
    expect(items).toContainEqual(
      expect.objectContaining({ kind: 'group', name: 'Cena · Carlos te lo pagó', total: 0 }),
    );
    expect(e.row(fuera)?.spent).toBe(eneBefore.row(fuera)?.spent);
    expect(e.data.summary.real).toEqual(eneBefore.data.summary.real);
    expect(d.r).toMatchObject({ ym: 202701, amount: 50, status: 'pagado' });
    expect(d.carlos?.remaining).toBe(270);
  });

  it('R7: Deshacer borra I, J y R; no con enero cerrado', async () => {
    const { repo, ene, fuera, state, aId } = await setup();
    const a = await aId();
    await repo.repayCover(a, '2027-01-05', fuera);
    await repo.saveMonth(ene.id, { closed: true });
    await expect(repo.undoRepayCover(a)).rejects.toThrow('enero 2027 está cerrado.');
    await repo.saveMonth(ene.id, { closed: false });
    await repo.undoRepayCover(a);
    expect((await state(ene)).movements.some((m) => m.concept.includes('su parte'))).toBe(false);
    expect((await state(ene)).movements.some((m) => m.offsets_movement_id !== null)).toBe(false);
    const s = await state();
    expect(s.r).toBeUndefined();
    expect(s.carlos?.remaining).toBe(320);
  });

  it('R8: J no se borra solo; I no cambia de importe; borrar I es deshacer', async () => {
    const { repo, ene, fuera, state, aId } = await setup();
    await repo.repayCover(await aId(), '2027-01-05', fuera);
    const e = await state(ene);
    const i = e.movements.find((m) => m.concept === 'Carlos (devuelve su parte)');
    const j = e.movements.find((m) => m.offsets_movement_id === i?.id);
    if (!i || !j) throw new Error('faltan I y J');
    await expect(repo.deleteMovement(j.id)).rejects.toThrow(
      'El ajuste va con su ingreso: usa «Deshacer».',
    );
    await expect(repo.saveMovement({ ...i, amount: -40 })).rejects.toThrow(/usa «Deshacer»/);
    await expect(repo.saveMovement({ ...j, status: 'cobrado' })).rejects.toThrow(/usa «Deshacer»/);
    // El concepto sí cambia.
    await repo.saveMovement({ ...i, concept: 'Bizum Carlos' });

    await repo.deleteMovement(i.id);
    expect((await state(ene)).movements.some((m) => m.id === j.id)).toBe(false);
    const s = await state();
    expect(s.r).toBeUndefined();
    expect(s.carlos?.remaining).toBe(320);
  });

  it('R9: fechas que no valen', async () => {
    const { repo, dic, fuera, aId } = await setup();
    const a = await aId();
    await expect(repo.repayCover(a, '2026-11-30', null)).rejects.toThrow(
      'No puede ser antes de diciembre 2026, el mes del gasto.',
    );
    await expect(repo.repayCover(a, '2027-02-03', fuera)).rejects.toThrow(
      'Abre antes febrero 2027.',
    );
    await repo.saveMonth(dic.id, { closed: true });
    await expect(repo.repayCover(a, '2026-12-21', null)).rejects.toThrow(
      'diciembre 2026 está cerrado.',
    );
  });

  it('R10: en otro mes hace falta una categoría que exista en él', async () => {
    const { repo, aId } = await setup();
    await expect(repo.repayCover(await aId(), '2027-01-05', null)).rejects.toThrow(
      'Elige una categoría.',
    );
  });

  it('borrar el mes del gasto deja I y J (suman 0), sin enlace', async () => {
    const { repo, dic, ene, fuera, aId } = await setup();
    await repo.repayCover(await aId(), '2027-01-05', fuera);
    await repo.deleteMonth(dic.id);
    const e = await repo.monthData(ene);
    const i = e.movements.find((m) => m.concept === 'Carlos (devuelve su parte)');
    expect(i?.debt_payment_id).toBe(null);
    expect(e.movements.some((m) => m.offsets_movement_id === i?.id)).toBe(true);
  });
});

describe('R11–R12', () => {
  it('R11: con dos personas, solo cambia la parte pagada; la otra se puede quitar', async () => {
    const { repo, carlos, cena, g, state } = await setup();
    const ana = await repo.saveDebt(debt('Ana', 56));
    await repo.saveMovement({ ...g, id: cena, amount: 90 });
    await repo.setMovementCovers(cena, [
      { debt_id: carlos, amount: 30 },
      { debt_id: ana, amount: 20 },
    ]);
    const s = await state();
    const carlosA = s.payments.find((p) => p.debt_id === carlos && p.ym === 202612);
    await repo.repayCover(carlosA?.id ?? '', '2026-12-21', null);

    const covers = (await state()).movements.filter((m) => m.covers_movement_id === cena);
    expect(covers.map((k) => [k.concept, k.status])).toEqual(
      expect.arrayContaining([
        ['Carlos (su parte)', 'cobrado'],
        ['Ana (su parte)', 'interno'],
      ]),
    );
    await repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 30 }]);
    await expect(repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 25 }])).rejects.toThrow(
      'Carlos ya te pagó su parte',
    );
  });

  it('R12: no se paga dos veces', async () => {
    const { repo, aId } = await setup();
    const a = await aId();
    await repo.repayCover(a, '2026-12-21', null);
    await expect(repo.repayCover(a, '2026-12-22', null)).rejects.toThrow(
      'Carlos ya te pagó su parte.',
    );
  });

  it('borrar la deuda deja K, I y J en sus meses', async () => {
    const { repo, ene, fuera, carlos, cena, state, aId } = await setup();
    await repo.repayCover(await aId(), '2027-01-05', fuera);
    await repo.deleteDebt(carlos);
    const d = await state();
    expect(d.movements.find((m) => m.concept === 'Carlos (su parte)')?.covers_movement_id).toBe(
      null,
    );
    expect(d.movements.some((m) => m.id === cena)).toBe(true);
    const e = await repo.monthData(ene);
    expect(e.movements.filter((m) => m.pay_group === 'Cena · Carlos te lo pagó')).toHaveLength(2);
  });
});
