// Orden de guardado del gasto y su enlace (spec 07 §8.3).
import { describe, expect, it } from 'vitest';
import { debtSummary } from '../domain';
import { saveMovementWithCover } from './coverActions';
import { MemoryRepo } from './MemoryRepo';
import type { MovementInput } from './Repo';

/** Un mes abierto, una categoría y Carlos. */
async function saveWithCoverSetup() {
  const repo = new MemoryRepo();
  const category = await repo.saveCategory({
    name: 'Comer fuera',
    grp: 'opcional',
    budget: 100,
    pool: null,
    external: false,
    sort: 1,
    active: true,
  });
  const month = await repo.openMonth(202612);
  const carlos = await repo.saveDebt({
    name: 'Carlos',
    direction: 'me_deben',
    total: 600,
    category_id: null,
    note: '',
    closed: false,
    sort: 0,
  });
  const base: MovementInput = {
    month_id: month.id,
    category_id: category,
    date: '2026-12-04',
    amount: 60,
    concept: 'Cena',
    status: 'cobrado',
    recurring_id: null,
  };
  const state = async (id: string) => {
    const { movements } = await repo.monthData(month);
    const cover = movements.find((m) => m.covers_movement_id === id);
    const payments = await repo.listDebtPayments();
    return {
      expense: movements.find((m) => m.id === id),
      cover,
      payment: payments.find((p) => p.id === cover?.debt_payment_id),
    };
  };
  return { repo, month, base, carlos, state };
}

describe('saveMovementWithCover', () => {
  it('crea el gasto y lo enlaza', async () => {
    const { repo, base, carlos, state } = await saveWithCoverSetup();
    const id = await saveMovementWithCover(repo, base, [{ debt_id: carlos, amount: 30 }], []);
    const s = await state(id);
    expect(s.cover).toMatchObject({ amount: -30, pay_group: 'Cena · Carlos' });
    expect(s.payment).toMatchObject({ amount: -30, concept: 'Cena' });
  });

  it('bajar a la vez el gasto (60 → 20) y su parte (30 → 10)', async () => {
    const { repo, base, carlos, state } = await saveWithCoverSetup();
    const id = await saveMovementWithCover(repo, base, [{ debt_id: carlos, amount: 30 }], []);
    await saveMovementWithCover(
      repo,
      { ...base, id, amount: 20 },
      [{ debt_id: carlos, amount: 10 }],
      [{ debt_id: carlos, amount: 30 }],
    );
    const s = await state(id);
    expect(s.expense?.amount).toBe(20);
    expect(s.cover?.amount).toBe(-10);
  });

  it('subir a la vez el gasto (60 → 100) y su parte (30 → 80)', async () => {
    const { repo, base, carlos, state } = await saveWithCoverSetup();
    const id = await saveMovementWithCover(repo, base, [{ debt_id: carlos, amount: 30 }], []);
    await saveMovementWithCover(
      repo,
      { ...base, id, amount: 100 },
      [{ debt_id: carlos, amount: 80 }],
      [{ debt_id: carlos, amount: 30 }],
    );
    expect((await state(id)).cover?.amount).toBe(-80);
  });

  it('el abono toma el concepto nuevo del gasto', async () => {
    const { repo, base, carlos, state } = await saveWithCoverSetup();
    const cover = [{ debt_id: carlos, amount: 30 }];
    const id = await saveMovementWithCover(repo, base, cover, []);
    await saveMovementWithCover(repo, { ...base, id, concept: 'Cena cumple' }, cover, cover);
    const s = await state(id);
    expect(s.payment?.concept).toBe('Cena cumple');
    expect(s.cover?.pay_group).toBe('Cena · Carlos');
  });

  it('quitar el enlace y pasar a ingreso en el mismo guardado', async () => {
    const { repo, base, carlos, state } = await saveWithCoverSetup();
    const cover = [{ debt_id: carlos, amount: 30 }];
    const id = await saveMovementWithCover(repo, base, cover, []);
    await saveMovementWithCover(repo, { ...base, id, amount: -60 }, [], cover);
    const s = await state(id);
    expect(s.expense?.amount).toBe(-60);
    expect(s.cover).toBeUndefined();
    expect(s.payment).toBeUndefined();
  });

  it('con una persona nueva crea su deuda (me debe, total 0) y la enlaza', async () => {
    const { repo, base, state } = await saveWithCoverSetup();
    const id = await saveMovementWithCover(
      repo,
      base,
      [{ new_debt_name: ' Lucía ', amount: 30 }],
      [],
    );
    const lucia = (await repo.listDebts()).find((d) => d.name === 'Lucía');
    expect(lucia).toMatchObject({ direction: 'me_deben', total: 0, category_id: null, sort: 1 });
    const s = await state(id);
    expect(s.payment).toMatchObject({ debt_id: lucia?.id, amount: -30, status: 'pagado' });
    expect(s.cover).toMatchObject({ concept: 'Lucía (su parte)', pay_group: 'Cena · Lucía' });
    const payments = await repo.listDebtPayments();
    expect(lucia && debtSummary(lucia, payments, 202612).remaining).toBe(30);
  });

  it('si el enlace falla, la deuda nueva no se queda', async () => {
    const { repo, base } = await saveWithCoverSetup();
    await expect(
      saveMovementWithCover(repo, base, [{ new_debt_name: 'Lucía', amount: 70 }], []),
    ).rejects.toThrow('No puede ser mayor que el gasto (60,00 €).');
    expect((await repo.listDebts()).map((d) => d.name)).toEqual(['Carlos']);
  });

  it('un movimiento sin enlace se guarda sin más', async () => {
    const { repo, base, state } = await saveWithCoverSetup();
    const id = await saveMovementWithCover(repo, base, [], []);
    expect((await state(id)).expense?.amount).toBe(60);
  });
});

describe('saveMovementWithCover con varias personas (spec 07 §8.6)', () => {
  it('F20: dos personas nuevas, cada una con su deuda', async () => {
    const { repo, base } = await saveWithCoverSetup();
    const id = await saveMovementWithCover(
      repo,
      { ...base, amount: 90 },
      [
        { new_debt_name: 'Lucía', amount: 30 },
        { new_debt_name: 'Marta', amount: 30 },
      ],
      [],
    );
    const debts = await repo.listDebts();
    const payments = await repo.listDebtPayments();
    for (const name of ['Lucía', 'Marta']) {
      const d = debts.find((x) => x.name === name);
      expect(d).toMatchObject({ direction: 'me_deben', total: 0 });
      expect(d && debtSummary(d, payments, 202612).remaining).toBe(30);
    }
    const { movements } = await repo.monthData((await repo.listMonths())[0]!);
    expect(movements.find((m) => m.id === id)?.pay_group).toBe('Cena · Lucía y Marta');
  });

  it('F20: si el enlace falla, no se queda ninguna de las personas nuevas', async () => {
    const { repo, base } = await saveWithCoverSetup();
    await expect(
      saveMovementWithCover(
        repo,
        { ...base, amount: 90 },
        [
          { new_debt_name: 'Lucía', amount: 60 },
          { new_debt_name: 'Marta', amount: 60 },
        ],
        [],
      ),
    ).rejects.toThrow('Entre todos no puede pasar del gasto (90,00 €).');
    expect((await repo.listDebts()).map((d) => d.name)).toEqual(['Carlos']);
  });

  it('bajar el gasto (90 → 40) a la vez que se quita una persona', async () => {
    const { repo, base, carlos } = await saveWithCoverSetup();
    const ana = await repo.saveDebt({
      name: 'Ana',
      direction: 'me_deben',
      total: 0,
      category_id: null,
      note: '',
      closed: false,
      sort: 1,
    });
    const both = [
      { debt_id: carlos, amount: 30 },
      { debt_id: ana, amount: 20 },
    ];
    const id = await saveMovementWithCover(repo, { ...base, amount: 90 }, both, []);
    await saveMovementWithCover(
      repo,
      { ...base, id, amount: 40 },
      [{ debt_id: carlos, amount: 30 }],
      both,
    );
    const { movements } = await repo.monthData((await repo.listMonths())[0]!);
    expect(movements.find((m) => m.id === id)?.amount).toBe(40);
    expect(movements.filter((m) => m.covers_movement_id === id).map((m) => m.amount)).toEqual([
      -30,
    ]);
  });

  it('subir el gasto (90 → 120) a la vez que se añade una persona', async () => {
    const { repo, base, carlos } = await saveWithCoverSetup();
    const id = await saveMovementWithCover(
      repo,
      { ...base, amount: 90 },
      [{ debt_id: carlos, amount: 30 }],
      [],
    );
    await saveMovementWithCover(
      repo,
      { ...base, id, amount: 120 },
      [
        { debt_id: carlos, amount: 30 },
        { new_debt_name: 'Lucía', amount: 80 },
      ],
      [{ debt_id: carlos, amount: 30 }],
    );
    const { movements } = await repo.monthData((await repo.listMonths())[0]!);
    expect(movements.filter((m) => m.covers_movement_id === id).map((m) => m.amount)).toEqual([
      -30, -80,
    ]);
  });
});
