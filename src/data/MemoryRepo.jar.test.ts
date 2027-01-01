// Deuda pagada con una hucha en MemoryRepo (spec 07 §9, casos G con ym = 202612).
import { describe, expect, it } from 'vitest';
import { debtSummary, jarBalance } from '../domain';
import type { Recurring } from '../domain';
import { MemoryRepo } from './MemoryRepo';
import type { DebtInput } from './Repo';

const YM = 202612;

const cesar: DebtInput = {
  name: 'César',
  direction: 'debo',
  total: 250,
  category_id: null,
  note: '',
  closed: false,
  sort: 0,
};

/** Categoría "Huchas", hucha "Préstamo César" (25 × 10 desde 202701) y la deuda de César. */
async function setup(jar: Partial<Omit<Recurring, 'id' | 'category_id'>> = {}) {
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
  const jarId = await repo.saveRecurring({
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
    ...jar,
  });
  const debtId = await repo.saveDebt(cesar);
  const payments = async () => (await repo.listDebtPayments()).filter((p) => p.debt_id === debtId);
  const summary = async () => debtSummary({ id: debtId, total: 250 }, await payments(), YM);
  const debt = async () => (await repo.listDebts()).find((d) => d.id === debtId)!;
  const movementsOf = async (ym: number) => {
    const month = (await repo.getMonth(ym))!;
    return (await repo.monthData(month)).movements;
  };
  return { repo, cat, jarId, debtId, payments, summary, debt, movementsOf };
}

describe('enlazar (§9.1)', () => {
  it('G1: 10 abonos pendientes de 25, sin categoría y sin aviso', async () => {
    const { repo, cat, jarId, debtId, payments, summary, debt } = await setup();
    await repo.saveDebt({ ...cesar, id: debtId, category_id: cat });
    await repo.linkDebtJar(debtId, jarId, 202701);

    expect(await debt()).toMatchObject({ recurring_id: jarId, category_id: null });
    const list = await payments();
    expect(list).toHaveLength(10);
    expect(list.map((p) => p.ym)).toEqual([
      202701, 202702, 202703, 202704, 202705, 202706, 202707, 202708, 202709, 202710,
    ]);
    expect(list.every((p) => p.amount === 25 && p.status === 'pendiente')).toBe(true);
    expect(await summary()).toMatchObject({ remaining: 250, planned: 250, unplanned: 0 });
  });

  it('con hucha, la deuda no acepta categoría; editar lo demás conserva la hucha', async () => {
    const { repo, cat, jarId, debtId, debt } = await setup();
    await repo.linkDebtJar(debtId, jarId, 202701);
    await expect(repo.saveDebt({ ...cesar, id: debtId, category_id: cat })).rejects.toThrow(
      'Una deuda que se paga con una hucha no tiene categoría en el Mes.',
    );
    await repo.saveDebt({ ...(await debt()), note: 'préstamo' });
    expect(await debt()).toMatchObject({ recurring_id: jarId, note: 'préstamo' });
  });

  it('G5: meses abiertos; 202611 cobrado y 202612 previsto quedan enlazados', async () => {
    const { repo, jarId, debtId, payments, summary, movementsOf } = await setup({
      start_ym: 202610,
    });
    for (const ym of [202610, 202611, 202612]) await repo.openMonth(ym);
    for (const ym of [202610, 202611]) {
      const [q] = await movementsOf(ym);
      await repo.saveMovement({ ...q!, status: 'cobrado' });
    }
    await repo.linkDebtJar(debtId, jarId, 202611);

    const list = await payments();
    expect(list.map((p) => [p.ym, p.amount, p.status])).toEqual([
      [202611, 25, 'pagado'],
      [202612, 25, 'pendiente'],
      ...[202701, 202702, 202703, 202704, 202705, 202706, 202707, 202708].map((ym) => [
        ym,
        25,
        'pendiente',
      ]),
    ]);
    expect((await movementsOf(202610))[0]!.debt_payment_id).toBeNull();
    expect((await movementsOf(202611))[0]!.debt_payment_id).toBe(list[0]!.id);
    expect((await movementsOf(202612))[0]!.debt_payment_id).toBe(list[1]!.id);
    expect(await summary()).toMatchObject({ remaining: 225, planned: 225, unplanned: 0 });
  });

  it('G6: cuota 30 → 9 abonos y sobran 20', async () => {
    const { repo, jarId, debtId, payments, summary } = await setup({ amount: 30 });
    await repo.linkDebtJar(debtId, jarId, 202701);
    expect(await payments()).toHaveLength(9);
    expect((await summary()).unplanned).toBe(-20);
  });

  it('G8: sustituye los pendientes (y su previsto "(abono)"); el pagado se queda', async () => {
    const { repo, cat, jarId, debtId, payments, summary, movementsOf } = await setup();
    await repo.saveDebt({ ...cesar, id: debtId, category_id: cat });
    const save = (ym: number, amount: number, status: 'pendiente' | 'pagado') =>
      repo.saveDebtPayment({ debt_id: debtId, ym, amount, status, concept: '' });
    const paid = await save(202611, 50, 'pagado');
    await save(202701, 100, 'pendiente');
    await save(202702, 100, 'pendiente');
    // Al abrir 202701 entran la cuota de la hucha y el previsto "César (abono)" de 100.
    await repo.openMonth(202701);
    expect((await movementsOf(202701)).map((m) => m.concept)).toEqual([
      'Préstamo César (1/10)',
      'César (abono)',
    ]);

    await repo.linkDebtJar(debtId, jarId, 202701);
    const list = await payments();
    expect(list.find((p) => p.id === paid)).toMatchObject({ amount: 50, status: 'pagado' });
    const fresh = list.filter((p) => p.id !== paid);
    expect(fresh.map((p) => p.ym)).toEqual([
      202701, 202702, 202703, 202704, 202705, 202706, 202707, 202708,
    ]);
    const movements = await movementsOf(202701);
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({ concept: 'Préstamo César (1/10)' });
    expect(movements[0]!.debt_payment_id).toBe(fresh[0]!.id);
    expect(await summary()).toMatchObject({ remaining: 200, planned: 200 });
  });

  it('G10: deuda que me deben, hucha aplazada o ya enlazada a otra deuda', async () => {
    const { repo, cat, jarId, debtId } = await setup();
    const carlos = await repo.saveDebt({ ...cesar, name: 'Carlos', direction: 'me_deben' });
    await expect(repo.linkDebtJar(carlos, jarId, 202701)).rejects.toThrow(
      'Solo se puede pagar con una hucha lo que debes.',
    );
    const deferred = await repo.saveRecurring({
      category_id: cat,
      concept: 'Furbo',
      amount: 3.2,
      installments: 12,
      start_ym: 202609,
      initial_status: 'previsto',
      jar_group: null,
      deferred: true,
      initial_balance: 0,
      active: true,
      sort: 1,
    });
    await expect(repo.linkDebtJar(debtId, deferred, 202701)).rejects.toThrow(
      'Elige una hucha activa con cuotas.',
    );
    await repo.linkDebtJar(debtId, jarId, 202701);
    const ana = await repo.saveDebt({ ...cesar, name: 'Ana' });
    await expect(repo.linkDebtJar(ana, jarId, 202701)).rejects.toThrow(
      'Esa hucha ya paga la deuda «César».',
    );
  });
});

describe('abrir un mes y sincronizar (§9.2 y §9.3)', () => {
  async function linked(jar: Partial<Omit<Recurring, 'id' | 'category_id'>> = {}) {
    const s = await setup(jar);
    await s.repo.linkDebtJar(s.debtId, s.jarId, 202701);
    await s.repo.openMonth(202701);
    const [quota] = await s.movementsOf(202701);
    const first = (await s.payments())[0]!;
    const payment = async () => (await s.payments()).find((p) => p.id === first.id);
    return { ...s, quota: quota!, first, payment };
  }

  it('G2: la cuota sale prevista y enlazada; no se crea "César (abono)"', async () => {
    const { quota, first, movementsOf } = await linked();
    expect(await movementsOf(202701)).toHaveLength(1);
    expect(quota).toMatchObject({
      concept: 'Préstamo César (1/10)',
      status: 'previsto',
      amount: 25,
      debt_payment_id: first.id,
    });
  });

  it('G3: la cuota pasa a cobrado → abono pagado 25, resto 225', async () => {
    const { repo, quota, payment, summary } = await linked();
    await repo.saveMovement({ ...quota, status: 'cobrado' });
    expect(await payment()).toMatchObject({ amount: 25, status: 'pagado' });
    expect((await summary()).remaining).toBe(225);
  });

  it('G4: cobrado por 20 → el abono sigue pendiente (se ofrece replanificar los 5)', async () => {
    const { repo, quota, payment } = await linked();
    await repo.saveMovement({ ...quota, amount: 20, status: 'cobrado' });
    expect(await payment()).toMatchObject({ amount: 25, status: 'pendiente' });
    await repo.replanDebtPayment((await payment())!.id, 20, 'extra');
    expect(await payment()).toMatchObject({ amount: 20, status: 'pagado' });
  });

  it('G7: la hucha nace interna → abono pagado al abrir, resto 225', async () => {
    const { quota, payment, summary } = await linked({ initial_status: 'interno' });
    expect(quota.status).toBe('interno');
    expect(await payment()).toMatchObject({ amount: 25, status: 'pagado' });
    expect((await summary()).remaining).toBe(225);
  });

  it('G9: la cuota de 202703 se cambia a 15 → abono 15 y "Faltan 10"', async () => {
    const { repo, payments, summary, movementsOf } = await linked();
    await repo.openMonth(202702);
    await repo.openMonth(202703);
    const [march] = await movementsOf(202703);
    await repo.saveMovement({ ...march!, amount: 15 });
    expect((await payments()).find((p) => p.ym === 202703)).toMatchObject({
      amount: 15,
      status: 'pendiente',
    });
    expect((await summary()).unplanned).toBe(10);
  });

  it('G11: dejar de pagar con la hucha', async () => {
    const { repo, debtId, quota, payments, debt, movementsOf } = await linked();
    await repo.unlinkDebtJar(debtId);
    expect((await debt()).recurring_id).toBeNull();
    expect((await repo.getMovement(quota.id))?.debt_payment_id).toBeNull();
    const list = await payments();
    expect(list).toHaveLength(10);
    expect(list.every((p) => p.status === 'pendiente')).toBe(true);
    await repo.openMonth(202702);
    expect((await movementsOf(202702))[0]!.debt_payment_id).toBeNull();
  });

  it('G11: las cuotas cobradas conservan su enlace al dejar la hucha', async () => {
    const { repo, debtId, quota, first } = await linked();
    await repo.saveMovement({ ...quota, status: 'cobrado' });
    await repo.unlinkDebtJar(debtId);
    expect((await repo.getMovement(quota.id))?.debt_payment_id).toBe(first.id);
  });

  it('G12: con las 10 cuotas pagadas el resto es 0 y se puede desactivar la hucha', async () => {
    const { repo, jarId, summary } = await linked({ initial_status: 'interno' });
    for (let ym = 202702; ym <= 202710; ym++) await repo.openMonth(ym);
    expect((await summary()).remaining).toBe(0);
    const jar = (await repo.listRecurring()).find((r) => r.id === jarId)!;
    await repo.saveRecurring({ ...jar, active: false });
    expect((await repo.listRecurring()).find((r) => r.id === jarId)?.active).toBe(false);
  });

  it('borrar la hucha deja la deuda sin hucha; borrar la deuda no toca la hucha', async () => {
    const s = await linked();
    await s.repo.deleteRecurring(s.jarId);
    expect((await s.debt()).recurring_id).toBeNull();

    const t = await linked();
    await t.repo.deleteDebt(t.debtId);
    expect((await t.repo.listRecurring()).map((r) => r.id)).toEqual([t.jarId]);
    expect((await t.repo.getMovement(t.quota.id))?.debt_payment_id).toBeNull();
  });

  it('listRecurringMovements: las cuotas de la hucha en todos los meses', async () => {
    const { repo, jarId } = await linked();
    await repo.openMonth(202702);
    const list = await repo.listRecurringMovements(jarId);
    expect(list.map((m) => m.concept).sort()).toEqual([
      'Préstamo César (1/10)',
      'Préstamo César (2/10)',
    ]);
  });
});

describe('saldo de las huchas (spec 01 §7)', () => {
  it('guarda el saldo inicial y listJarMovements da las cuotas con su ym', async () => {
    const { repo, jarId, movementsOf } = await setup({ initial_balance: 45.004, start_ym: 202611 });
    expect((await repo.listRecurring()).find((r) => r.id === jarId)?.initial_balance).toBe(45);
    for (const ym of [202611, 202612]) await repo.openMonth(ym);
    const nov = (await movementsOf(202611)).find((m) => m.recurring_id === jarId);
    await repo.saveMovement({ ...nov!, status: 'cobrado' });
    const all = await repo.listJarMovements();
    expect(all.map((m) => [m.ym, m.recurring_id, m.status])).toEqual([
      [202611, jarId, 'cobrado'],
      [202612, jarId, 'previsto'],
    ]);
    const [jar] = await repo.listRecurring();
    // Sin deuda enlazada (setup no la enlaza): 45 + 25 cobrado; el previsto no cuenta.
    expect(jarBalance(jar!, all, [], 202612)).toBe(70);
  });

  it('los datos del modo demo guardados antes de la 0013 cargan con saldo inicial 0', async () => {
    const storage = new Map<string, string>();
    const store = {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => void storage.set(k, v),
    };
    const repo = new MemoryRepo({ storage: store });
    await repo.saveRecurring({
      category_id: await repo.saveCategory({
        name: 'Gato',
        grp: 'fijo',
        budget: 0,
        pool: null,
        external: false,
        sort: 0,
        active: true,
      }),
      concept: 'Hucha',
      amount: 4.5,
      installments: 12,
      start_ym: 202601,
      initial_status: 'previsto',
      jar_group: null,
      deferred: false,
      initial_balance: 10,
      active: true,
      sort: 0,
    });
    const [key, raw] = [...storage][0]!;
    const old = JSON.parse(raw) as { recurring: Record<string, unknown>[] };
    for (const r of old.recurring) delete r.initial_balance;
    storage.set(key, JSON.stringify(old));
    const [r] = await new MemoryRepo({ storage: store }).listRecurring();
    expect(r?.initial_balance).toBe(0);
  });
});
