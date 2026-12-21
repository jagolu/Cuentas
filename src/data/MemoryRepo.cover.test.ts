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

    await repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 30 }]);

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
    await repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 60 }]);
    const s = await state();
    expect(s.row(fuera)?.spent).toBe(0);
    expect(s.carlos?.remaining).toBe(330);
  });
});

describe('F3–F5: errores y cambios', () => {
  it('F3: su parte mayor que el gasto o 0 no se guarda', async () => {
    const { repo, carlos, cena, state } = await setup();
    await expect(repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 70 }])).rejects.toThrow(
      'No puede ser mayor que el gasto (60,00 €).',
    );
    await expect(repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 0 }])).rejects.toThrow(
      'La parte tiene que ser mayor que 0.',
    );
    const s = await state();
    expect(s.movements.some((m) => m.covers_movement_id === cena)).toBe(false);
    expect(s.carlos?.remaining).toBe(270);
  });

  it('solo se enlaza a deudas "me deben"', async () => {
    const { repo, cena } = await setup();
    const cesar = (await repo.listDebts()).find((d) => d.name === 'César')?.id ?? '';
    await expect(repo.setMovementCovers(cena, [{ debt_id: cesar, amount: 30 }])).rejects.toThrow(
      'Solo se puede enlazar a alguien que te debe.',
    );
  });

  it('F4: cambiar su parte a 25 cambia compensación y abono', async () => {
    const { repo, fuera, carlos, cena, state } = await setup();
    await repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 30 }]);
    await repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 25 }]);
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
    await repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 30 }]);
    const ana = (await repo.listDebts()).find((d) => d.name === 'Ana')?.id ?? '';
    await repo.setMovementCovers(cena, [{ debt_id: ana, amount: 30 }]);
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
    await repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 30 }]);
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
    await repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 30 }]);
    const data = await repo.monthData(month);
    const recurring = await repo.listRecurring();
    const jar = data.movements.find(
      (m) => recurring.find((r) => r.id === m.recurring_id)?.installments != null,
    );
    const k = data.movements.find((m) => m.covers_movement_id === cena);
    for (const id of [jar?.id ?? '', k?.id ?? '']) {
      await expect(repo.setMovementCovers(id, [{ debt_id: carlos, amount: 1 }])).rejects.toThrow(
        'Este movimiento no se puede pagar por otra persona.',
      );
    }
  });
});

describe('F6–F7: borrar y quitar el enlace', () => {
  it('F6: borrar el gasto borra compensación y abono', async () => {
    const { repo, carlos, cena, state } = await setup();
    await repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 30 }]);
    await repo.deleteMovement(cena);
    const s = await state();
    expect(s.movements.some((m) => m.covers_movement_id === cena)).toBe(false);
    expect(s.payments).toHaveLength(5);
    expect(s.carlos?.remaining).toBe(270);
    expect(s.balance).toBe(126.6);
  });

  it('F7: quitar el enlace deja el gasto suelto', async () => {
    const { repo, fuera, carlos, cena, state } = await setup();
    await repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 30 }]);
    await repo.setMovementCovers(cena, []);
    const s = await state();
    expect(s.movements.find((m) => m.id === cena)).toMatchObject({ amount: 60, pay_group: null });
    expect(s.movements.some((m) => m.covers_movement_id === cena)).toBe(false);
    expect(s.payments).toHaveLength(5);
    expect(s.row(fuera)?.spent).toBe(60);
    // Sin enlace no hace nada.
    await repo.setMovementCovers(cena, []);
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
    await repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 30 }]);
    let s = await state();
    expect(s.movements.find((m) => m.covers_movement_id === cena)?.pay_group).toBe('Sábado');

    await repo.setMovementCovers(cena, []);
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
    await repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 30 }]);
    const s = await state();
    expect(s.movements.find((m) => m.id === cena)?.pay_group).toBe('Cena · Carlos (2)');
  });

  it('borrar el abono desde Atrasos borra la compensación y deja el gasto', async () => {
    const { repo, carlos, cena, state } = await setup();
    await repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 30 }]);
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
    await repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 30 }]);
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
    await repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 30 }]);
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
    await repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 30 }]);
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
    await repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 30 }]);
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
    await repo.setMovementCovers(gasto, [{ debt_id: saldada, amount: 15 }]);
    const d = (await repo.listDebts()).find((x) => x.id === saldada);
    expect(d?.closed).toBe(false);
    const payments = await repo.listDebtPayments();
    expect(d && debtSummary(d, payments, YM).remaining).toBe(15);
    expect((await state()).movements.some((m) => m.id === cena)).toBe(true);
  });

  it('borrar el mes se lleva gasto, compensación y abono', async () => {
    const { repo, month, carlos, cena } = await setup();
    await repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 30 }]);
    await repo.deleteMonth(month.id);
    const payments = (await repo.listDebtPayments()).filter((p) => p.debt_id === carlos);
    expect(payments).toHaveLength(5);
  });
});

describe('F14–F19: varias personas (spec 07 §8.7)', () => {
  /** Cena de 90 € en "Comer fuera / basura", con Carlos 30 y Ana 20. */
  async function setupMany(status: Movement['status'] = 'cobrado') {
    const base = await setup(status);
    const { repo, month, fuera } = base;
    await repo.deleteMovement(base.cena);
    const cena = await repo.saveMovement({
      month_id: month.id,
      category_id: fuera,
      date: '2026-12-04',
      amount: 90,
      concept: 'Cena',
      status,
      recurring_id: null,
    });
    const ana = (await repo.listDebts()).find((d) => d.name === 'Ana')?.id ?? '';
    const anaRemaining = async () => {
      const [debts, payments] = await Promise.all([repo.listDebts(), repo.listDebtPayments()]);
      const debt = debts.find((d) => d.id === ana);
      return debt && debtSummary(debt, payments, YM).remaining;
    };
    const both = [
      { debt_id: base.carlos, amount: 30 },
      { debt_id: ana, amount: 20 },
    ];
    return { ...base, cena, ana, anaRemaining, both };
  }

  it('F14: una compensación y un abono por persona, y el grupo con los dos nombres', async () => {
    const { repo, fuera, carlos, ana, cena, both, state, anaRemaining } = await setupMany();
    await repo.setMovementCovers(cena, both);

    const s = await state();
    const ks = s.movements.filter((m) => m.covers_movement_id === cena);
    expect(ks).toEqual([
      expect.objectContaining({
        amount: -30,
        concept: 'Carlos (su parte)',
        status: 'interno',
        pay_group: 'Cena · Carlos y Ana',
      }),
      expect.objectContaining({
        amount: -20,
        concept: 'Ana (su parte)',
        status: 'interno',
        pay_group: 'Cena · Carlos y Ana',
      }),
    ]);
    expect(s.movements.find((m) => m.id === cena)?.pay_group).toBe('Cena · Carlos y Ana');
    const items = groupMonthMovements(
      s.movements.filter((m) => m.category_id === fuera),
      s.recurring,
    );
    expect(items).toEqual([
      expect.objectContaining({ kind: 'group', name: 'Cena · Carlos y Ana', total: 40 }),
    ]);
    expect(s.row(fuera)).toMatchObject({ spent: 40, remaining: 60 });

    const payments = await repo.listDebtPayments();
    const linked = ks.map((k) => payments.find((p) => p.id === k.debt_payment_id));
    expect(linked).toEqual([
      expect.objectContaining({ debt_id: carlos, amount: -30, status: 'pagado', concept: 'Cena' }),
      expect.objectContaining({ debt_id: ana, amount: -20, status: 'pagado', concept: 'Cena' }),
    ]);
    expect(s.carlos?.remaining).toBe(300);
    expect(await anaRemaining()).toBe(76);
    expect(s.balance).toBe(176.6);
  });

  it('F15: entre todos no pueden pasar del gasto, ni repetir persona', async () => {
    const { repo, carlos, ana, cena, state } = await setupMany();
    await expect(
      repo.setMovementCovers(cena, [
        { debt_id: carlos, amount: 60 },
        { debt_id: ana, amount: 40 },
      ]),
    ).rejects.toThrow('Entre todos no puede pasar del gasto (90,00 €).');
    await expect(
      repo.setMovementCovers(cena, [
        { debt_id: carlos, amount: 30 },
        { debt_id: carlos, amount: 20 },
      ]),
    ).rejects.toThrow('Esa persona ya está en la lista.');
    expect((await state()).movements.some((m) => m.covers_movement_id === cena)).toBe(false);
  });

  it('F16: quitar a Ana deja a Carlos y el grupo', async () => {
    const { repo, fuera, carlos, cena, both, state, anaRemaining } = await setupMany();
    await repo.setMovementCovers(cena, both);
    const carlosK = (await state()).movements.find((m) => m.concept === 'Carlos (su parte)');
    await repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 30 }]);

    const s = await state();
    const ks = s.movements.filter((m) => m.covers_movement_id === cena);
    expect(ks).toEqual([
      expect.objectContaining({ id: carlosK?.id, amount: -30, pay_group: 'Cena · Carlos y Ana' }),
    ]);
    expect(s.movements.find((m) => m.id === cena)?.pay_group).toBe('Cena · Carlos y Ana');
    expect(s.row(fuera)?.spent).toBe(60);
    expect(s.carlos?.remaining).toBe(300);
    expect(await anaRemaining()).toBe(56);
  });

  it('cambiar la parte de una persona y añadir otra en el mismo guardado', async () => {
    const { repo, fuera, carlos, ana, cena, state, anaRemaining } = await setupMany();
    await repo.setMovementCovers(cena, [{ debt_id: carlos, amount: 30 }]);
    await repo.setMovementCovers(cena, [
      { debt_id: carlos, amount: 25 },
      { debt_id: ana, amount: 35 },
    ]);
    const s = await state();
    const ks = s.movements.filter((m) => m.covers_movement_id === cena);
    // El grupo se creó con Carlos y no cambia de nombre; Ana entra en él.
    expect(ks.map((k) => [k.concept, k.amount, k.pay_group])).toEqual([
      ['Carlos (su parte)', -25, 'Cena · Carlos'],
      ['Ana (su parte)', -35, 'Cena · Carlos'],
    ]);
    expect(s.row(fuera)?.spent).toBe(30);
    expect(s.carlos?.remaining).toBe(295);
    expect(await anaRemaining()).toBe(91);
  });

  it('F17: el gasto no puede bajar de la suma de las partes', async () => {
    const { repo, month, fuera, cena, both } = await setupMany();
    await repo.setMovementCovers(cena, both);
    const input = {
      id: cena,
      month_id: month.id,
      category_id: fuera,
      date: '2026-12-04',
      concept: 'Cena',
      status: 'cobrado' as const,
      recurring_id: null,
    };
    await expect(repo.saveMovement({ ...input, amount: 45 })).rejects.toThrow(
      'Sus partes (50,00 €) suman más que el gasto.',
    );
    await expect(repo.saveMovement({ ...input, amount: 50 })).resolves.toBe(cena);
  });

  it('F18: borrar en Atrasos el abono de Carlos quita solo su parte', async () => {
    const { repo, fuera, cena, both, state, anaRemaining } = await setupMany();
    await repo.setMovementCovers(cena, both);
    const carlosK = (await state()).movements.find((m) => m.concept === 'Carlos (su parte)');
    await repo.deleteDebtPayment(carlosK?.debt_payment_id ?? '');

    const s = await state();
    expect(s.movements.filter((m) => m.covers_movement_id === cena)).toEqual([
      expect.objectContaining({ concept: 'Ana (su parte)', amount: -20 }),
    ]);
    expect(s.row(fuera)?.spent).toBe(70);
    expect(s.carlos?.remaining).toBe(270);
    expect(await anaRemaining()).toBe(76);
  });

  it('F19: borrar el gasto borra todas las compensaciones y abonos', async () => {
    const { repo, cena, both, state, anaRemaining } = await setupMany();
    await repo.setMovementCovers(cena, both);
    await repo.deleteMovement(cena);
    const s = await state();
    expect(s.movements.some((m) => m.covers_movement_id === cena)).toBe(false);
    expect(s.carlos?.remaining).toBe(270);
    expect(await anaRemaining()).toBe(56);
    expect(s.balance).toBe(126.6);
  });

  it('quitar el enlace con varias personas deja el gasto suelto', async () => {
    const { repo, fuera, cena, both, state } = await setupMany();
    await repo.setMovementCovers(cena, both);
    await repo.setMovementCovers(cena, []);
    const s = await state();
    expect(s.movements.filter((m) => m.category_id === fuera)).toEqual([
      expect.objectContaining({ id: cena, pay_group: null }),
    ]);
    expect(s.row(fuera)?.spent).toBe(90);
  });

  it('cambiar el gasto de categoría se lleva todas las compensaciones', async () => {
    const { repo, month, catId, cena, both, state } = await setupMany();
    await repo.setMovementCovers(cena, both);
    const otros = catId('Javi otros');
    await repo.saveMovement({
      id: cena,
      month_id: month.id,
      category_id: otros,
      date: '2026-12-05',
      amount: 90,
      concept: 'Cena',
      status: 'cobrado',
      recurring_id: null,
    });
    const s = await state();
    const ks = s.movements.filter((m) => m.covers_movement_id === cena);
    expect(ks).toHaveLength(2);
    for (const k of ks) {
      expect(k).toMatchObject({
        category_id: otros,
        date: '2026-12-05',
        pay_group: 'Cena · Carlos y Ana',
      });
    }
  });
});
