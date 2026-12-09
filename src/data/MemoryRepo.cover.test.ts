// Pago por otra persona en MemoryRepo (spec 07 §8.5, casos F1–F11). ym = 202612.
import { describe, expect, it } from 'vitest';
import { atrasosBalance, debtSummary, groupMonthMovements } from '../domain';
import type { Movement } from '../domain';
import { MemoryRepo } from './MemoryRepo';
import type { DebtInput } from './Repo';

const YM = 202612;
const debt = (name: string, direction: DebtInput['direction'], total: number): DebtInput => ({
  name,
  direction,
  total,
  category_id: null,
  note: '',
  closed: false,
  sort: 0,
});

/** Seed + 202612 abierto + Carlos (B1), Ana y César (C1). */
async function setup(status: Movement['status'] = 'cobrado') {
  const repo = new MemoryRepo();
  await repo.seedFromExcel();
  const month = await repo.openMonth(YM);
  const categories = await repo.listCategories();
  const catId = (name: string) => categories.find((c) => c.name === name)?.id ?? '';
  const fuera = catId('Comer fuera / basura');

  const carlos = await repo.saveDebt(debt('Carlos', 'me_deben', 600));
  const b1: [number, number, 'pagado' | 'perdonado' | 'pendiente'][] = [
    [202512, 20, 'pagado'],
    [202601, 300, 'perdonado'],
    [202602, 40, 'pagado'],
    [202607, -30, 'pagado'],
    [202706, 270, 'pendiente'],
  ];
  for (const [ym, amount, st] of b1) {
    await repo.saveDebtPayment({ debt_id: carlos, ym, amount, status: st, concept: '' });
  }
  await repo.saveDebt(debt('Ana', 'me_deben', 56));
  await repo.saveDebt(debt('César', 'debo', 250));

  const cena = await repo.saveMovement({
    month_id: month.id,
    category_id: fuera,
    date: '2026-12-04',
    amount: 60,
    concept: 'Cena',
    status,
    recurring_id: null,
  });

  const state = async () => {
    const [data, debts, payments, recurring] = await Promise.all([
      repo.monthData(month),
      repo.listDebts(),
      repo.listDebtPayments(),
      repo.listRecurring(),
    ]);
    const carlosDebt = debts.find((d) => d.id === carlos);
    return {
      data,
      movements: data.movements,
      row: (id: string) => data.summary.rows.find((r) => r.id === id),
      payments: payments.filter((p) => p.debt_id === carlos),
      carlos: carlosDebt && debtSummary(carlosDebt, payments, YM),
      carlosDebt,
      balance: atrasosBalance(recurring, debts, payments, YM).balance,
      recurring: new Map(recurring.map((r) => [r.id, r])),
    };
  };
  return { repo, month, fuera, catId, carlos, cena, state };
}

describe('F1–F2: enlazar un gasto', () => {
  it('F1: cena 60 con su parte 30 → compensación, grupo, abono y resto 300', async () => {
    const { repo, fuera, carlos, cena, state } = await setup();
    const before = await state();
    expect(before.balance).toBe(126.6);

    await repo.setMovementCover(cena, { debt_id: carlos, amount: 30 });

    const s = await state();
    const k = s.movements.find((m) => m.covers_movement_id === cena);
    expect(k).toMatchObject({
      category_id: fuera,
      date: '2026-12-04',
      amount: -30,
      concept: 'Carlos (su parte)',
      status: 'interno',
      pay_group: 'Cena · Carlos',
    });
    expect(s.movements.find((m) => m.id === cena)?.pay_group).toBe('Cena · Carlos');
    const items = groupMonthMovements(
      s.movements.filter((m) => m.category_id === fuera),
      s.recurring,
    );
    expect(items).toEqual([
      expect.objectContaining({ kind: 'group', name: 'Cena · Carlos', total: 30 }),
    ]);
    expect(s.row(fuera)).toMatchObject({ spent: 30, remaining: 70 });

    const a = s.payments.find((p) => p.id === k?.debt_payment_id);
    expect(a).toMatchObject({ ym: YM, amount: -30, status: 'pagado', concept: 'Cena' });
    expect(s.carlos).toMatchObject({ paid: 300, remaining: 300, planned: 270, unplanned: 30 });
    expect(s.balance).toBe(156.6);
  });

  it('F2: con el gasto entero, la categoría no cuenta nada', async () => {
    const { repo, fuera, carlos, cena, state } = await setup();
    await repo.setMovementCover(cena, { debt_id: carlos, amount: 60 });
    const s = await state();
    expect(s.row(fuera)?.spent).toBe(0);
    expect(s.carlos?.remaining).toBe(330);
  });
});

describe('F3–F5: errores y cambios', () => {
  it('F3: su parte mayor que el gasto o 0 no se guarda', async () => {
    const { repo, carlos, cena, state } = await setup();
    await expect(repo.setMovementCover(cena, { debt_id: carlos, amount: 70 })).rejects.toThrow(
      'No puede ser mayor que el gasto (60,00 €).',
    );
    await expect(repo.setMovementCover(cena, { debt_id: carlos, amount: 0 })).rejects.toThrow(
      'La parte tiene que ser mayor que 0.',
    );
    const s = await state();
    expect(s.movements.some((m) => m.covers_movement_id === cena)).toBe(false);
    expect(s.carlos?.remaining).toBe(270);
  });

  it('solo se enlaza a deudas "me deben"', async () => {
    const { repo, cena } = await setup();
    const cesar = (await repo.listDebts()).find((d) => d.name === 'César')?.id ?? '';
    await expect(repo.setMovementCover(cena, { debt_id: cesar, amount: 30 })).rejects.toThrow(
      'Solo se puede enlazar a alguien que te debe.',
    );
  });

  it('F4: cambiar su parte a 25 cambia compensación y abono', async () => {
    const { repo, fuera, carlos, cena, state } = await setup();
    await repo.setMovementCover(cena, { debt_id: carlos, amount: 30 });
    await repo.setMovementCover(cena, { debt_id: carlos, amount: 25 });
    const s = await state();
    const covers = s.movements.filter((m) => m.covers_movement_id === cena);
    expect(covers).toHaveLength(1);
    expect(covers[0]?.amount).toBe(-25);
    expect(s.payments.filter((p) => p.ym === YM).map((p) => p.amount)).toEqual([-25]);
    expect(s.carlos?.remaining).toBe(295);
    expect(s.row(fuera)?.spent).toBe(35);
  });

  it('cambiar de deuda mueve el abono a la otra y conserva el grupo', async () => {
    const { repo, carlos, cena, state } = await setup();
    await repo.setMovementCover(cena, { debt_id: carlos, amount: 30 });
    const ana = (await repo.listDebts()).find((d) => d.name === 'Ana')?.id ?? '';
    await repo.setMovementCover(cena, { debt_id: ana, amount: 30 });
    const s = await state();
    const k = s.movements.find((m) => m.covers_movement_id === cena);
    expect(k).toMatchObject({ concept: 'Ana (su parte)', pay_group: 'Cena · Carlos' });
    expect(s.carlos?.remaining).toBe(270);
    const payments = await repo.listDebtPayments();
    expect(payments.find((p) => p.id === k?.debt_payment_id)).toMatchObject({
      debt_id: ana,
      amount: -30,
    });
  });

  it('F5: el gasto no puede bajar de su parte ni pasar a ingreso', async () => {
    const { repo, month, fuera, carlos, cena } = await setup();
    await repo.setMovementCover(cena, { debt_id: carlos, amount: 30 });
    const base = {
      id: cena,
      month_id: month.id,
      category_id: fuera,
      date: '2026-12-04',
      concept: 'Cena',
      status: 'cobrado' as const,
      recurring_id: null,
    };
    await expect(repo.saveMovement({ ...base, amount: 20 })).rejects.toThrow(
      'Su parte (30,00 €) es mayor que el gasto.',
    );
    await expect(repo.saveMovement({ ...base, amount: -60 })).rejects.toThrow(
      'Un ingreso no se puede pagar por otra persona; quita antes el enlace.',
    );
    await repo.saveMovement({ ...base, amount: 50, date: '2026-12-05' });
    const k = (await repo.monthData(month)).movements.find((m) => m.covers_movement_id === cena);
    expect(k).toMatchObject({ amount: -30, date: '2026-12-05' });
  });

  it('una cuota de hucha, una compensación o un ingreso no se pueden enlazar', async () => {
    const { repo, month, carlos, cena } = await setup();
    await repo.setMovementCover(cena, { debt_id: carlos, amount: 30 });
    const data = await repo.monthData(month);
    const recurring = await repo.listRecurring();
    const jar = data.movements.find(
      (m) => recurring.find((r) => r.id === m.recurring_id)?.installments != null,
    );
    const k = data.movements.find((m) => m.covers_movement_id === cena);
    for (const id of [jar?.id ?? '', k?.id ?? '']) {
      await expect(repo.setMovementCover(id, { debt_id: carlos, amount: 1 })).rejects.toThrow(
        'Este movimiento no se puede pagar por otra persona.',
      );
    }
  });
});

describe('F6–F7: borrar y quitar el enlace', () => {
  it('F6: borrar el gasto borra compensación y abono', async () => {
    const { repo, carlos, cena, state } = await setup();
    await repo.setMovementCover(cena, { debt_id: carlos, amount: 30 });
    await repo.deleteMovement(cena);
    const s = await state();
    expect(s.movements.some((m) => m.covers_movement_id === cena)).toBe(false);
    expect(s.payments).toHaveLength(5);
    expect(s.carlos?.remaining).toBe(270);
    expect(s.balance).toBe(126.6);
  });

  it('F7: quitar el enlace deja el gasto suelto', async () => {
    const { repo, fuera, carlos, cena, state } = await setup();
    await repo.setMovementCover(cena, { debt_id: carlos, amount: 30 });
    await repo.setMovementCover(cena, null);
    const s = await state();
    expect(s.movements.find((m) => m.id === cena)).toMatchObject({ amount: 60, pay_group: null });
    expect(s.movements.some((m) => m.covers_movement_id === cena)).toBe(false);
    expect(s.payments).toHaveLength(5);
    expect(s.row(fuera)?.spent).toBe(60);
    // Sin enlace no hace nada.
    await repo.setMovementCover(cena, null);
  });

  it('si el gasto ya estaba en un grupo con más pagos, la compensación entra en él y se queda', async () => {
    const { repo, month, fuera, carlos, cena, state } = await setup();
    const copas = await repo.saveMovement({
      month_id: month.id,
      category_id: fuera,
      date: '2026-12-04',
      amount: 20,
      concept: 'Copas',
      status: 'cobrado',
      recurring_id: null,
    });
    await repo.setPayGroup([cena, copas], 'Sábado');
    await repo.setMovementCover(cena, { debt_id: carlos, amount: 30 });
    let s = await state();
    expect(s.movements.find((m) => m.covers_movement_id === cena)?.pay_group).toBe('Sábado');

    await repo.setMovementCover(cena, null);
    s = await state();
    expect(s.movements.find((m) => m.id === cena)?.pay_group).toBe('Sábado');
  });

  it('el nombre del grupo no choca con otro de la categoría', async () => {
    const { repo, month, fuera, carlos, cena, state } = await setup();
    const add = (concept: string) =>
      repo.saveMovement({
        month_id: month.id,
        category_id: fuera,
        date: '2026-12-04',
        amount: 5,
        concept,
        status: 'cobrado',
        recurring_id: null,
      });
    await repo.setPayGroup([await add('a'), await add('b')], 'Cena · Carlos');
    await repo.setMovementCover(cena, { debt_id: carlos, amount: 30 });
    const s = await state();
    expect(s.movements.find((m) => m.id === cena)?.pay_group).toBe('Cena · Carlos (2)');
  });

  it('borrar el abono desde Atrasos borra la compensación y deja el gasto', async () => {
    const { repo, carlos, cena, state } = await setup();
    await repo.setMovementCover(cena, { debt_id: carlos, amount: 30 });
    const k = (await state()).movements.find((m) => m.covers_movement_id === cena);
    await repo.deleteDebtPayment(k?.debt_payment_id ?? '');
    const s = await state();
    expect(s.movements.some((m) => m.covers_movement_id === cena)).toBe(false);
    expect(s.movements.some((m) => m.id === cena)).toBe(true);
  });
});

describe('F8–F11', () => {
  it('F8: gasto previsto → Banco lo muestra, la compensación no; el abono ya está pagado', async () => {
    const { repo, month, carlos, cena, state } = await setup('previsto');
    await repo.setMovementCover(cena, { debt_id: carlos, amount: 30 });
    const pending = await repo.listPending();
    expect(pending.filter((m) => m.month_id === month.id && m.date === '2026-12-04')).toEqual([
      expect.objectContaining({ id: cena }),
    ]);
    expect(pending.some((m) => m.covers_movement_id !== null)).toBe(false);
    expect((await repo.listCleared()).some((m) => m.covers_movement_id !== null)).toBe(false);
    const s = await state();
    const pendingOfCena = s.movements.filter((m) => m.status === 'previsto' && m.id === cena);
    expect(pendingOfCena.map((m) => m.amount)).toEqual([60]);
    expect(s.payments.find((p) => p.ym === YM)?.status).toBe('pagado');
  });

  it('F9: cambiar el gasto de categoría se lleva la compensación y siguen agrupados', async () => {
    const { repo, month, catId, carlos, cena, state } = await setup();
    await repo.setMovementCover(cena, { debt_id: carlos, amount: 30 });
    const javi = catId('Javi otros');
    await repo.saveMovement({
      id: cena,
      month_id: month.id,
      category_id: javi,
      date: '2026-12-04',
      amount: 60,
      concept: 'Cena',
      status: 'cobrado',
      recurring_id: null,
    });
    const s = await state();
    const g = s.movements.find((m) => m.id === cena);
    const k = s.movements.find((m) => m.covers_movement_id === cena);
    expect(g).toMatchObject({ category_id: javi, pay_group: 'Cena · Carlos' });
    expect(k).toMatchObject({ category_id: javi, pay_group: 'Cena · Carlos', sort: g?.sort });
  });

  it('F10: borrar la deuda no toca el mes: gasto y compensación se quedan, sin enlace', async () => {
    const { repo, fuera, carlos, cena, state } = await setup();
    await repo.setMovementCover(cena, { debt_id: carlos, amount: 30 });
    const before = await state();
    const k = before.movements.find((m) => m.covers_movement_id === cena);
    await repo.deleteDebt(carlos);
    const s = await state();
    expect(s.movements).toHaveLength(before.movements.length);
    expect(s.movements.find((m) => m.id === cena)).toEqual(
      before.movements.find((m) => m.id === cena),
    );
    expect(s.movements.find((m) => m.id === k?.id)).toEqual({
      ...k,
      covers_movement_id: null,
      debt_payment_id: null,
    });
    expect(s.row(fuera)?.spent).toBe(30);
    expect(s.data.summary).toEqual(before.data.summary);
  });

  it('F10: la compensación que queda sin enlace no se borra al borrar otro abono', async () => {
    const { repo, carlos, cena, state } = await setup();
    await repo.setMovementCover(cena, { debt_id: carlos, amount: 30 });
    const k = (await state()).movements.find((m) => m.covers_movement_id === cena);
    await repo.deleteDebt(carlos);
    const ana = (await repo.listDebts()).find((d) => d.name === 'Ana')?.id ?? '';
    const otro = await repo.saveDebtPayment({
      debt_id: ana,
      ym: YM,
      amount: 5,
      status: 'pagado',
      concept: '',
    });
    await repo.deleteDebtPayment(otro);
    await repo.deleteMovement(cena);
    expect((await state()).movements.some((m) => m.id === k?.id)).toBe(true);
  });

  it('F11: enlazar a una deuda saldada la reabre', async () => {
    const { repo, month, fuera, cena, state } = await setup();
    const saldada = await repo.saveDebt({ ...debt('Ana', 'me_deben', 0), closed: true });
    const gasto = await repo.saveMovement({
      month_id: month.id,
      category_id: fuera,
      date: '2026-12-04',
      amount: 15,
      concept: 'Café',
      status: 'cobrado',
      recurring_id: null,
    });
    await repo.setMovementCover(gasto, { debt_id: saldada, amount: 15 });
    const d = (await repo.listDebts()).find((x) => x.id === saldada);
    expect(d?.closed).toBe(false);
    const payments = await repo.listDebtPayments();
    expect(d && debtSummary(d, payments, YM).remaining).toBe(15);
    expect((await state()).movements.some((m) => m.id === cena)).toBe(true);
  });

  it('borrar el mes se lleva gasto, compensación y abono', async () => {
    const { repo, month, carlos, cena } = await setup();
    await repo.setMovementCover(cena, { debt_id: carlos, amount: 30 });
    await repo.deleteMonth(month.id);
    const payments = (await repo.listDebtPayments()).filter((p) => p.debt_id === carlos);
    expect(payments).toHaveLength(5);
  });
});
