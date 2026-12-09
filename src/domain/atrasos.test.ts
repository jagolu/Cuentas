import { describe, expect, it } from 'vitest';
import {
  applyReplan,
  atrasosBalance,
  canDeleteDebt,
  laterPendingCount,
  debtMovementAmount,
  debtSummary,
  debtSyncFor,
  deferredSummary,
  planPayments,
  replan,
  type Debt,
  type DebtPayment,
  type DeferredRecurring,
} from './atrasos';
import { SEED_RECURRING } from './seed';

const YM = 202612;

const DEFERRED = new Set(['Amazon', 'Furbo', 'Crunchyroll']);
const seedDeferred: DeferredRecurring[] = SEED_RECURRING.filter((r) => DEFERRED.has(r.concept)).map(
  (r) => ({
    id: r.concept,
    concept: r.concept,
    amount: r.amount,
    installments: r.installments ?? null,
    start_ym: r.start_ym ?? null,
    active: true,
    deferred: true,
  }),
);

let seq = 0;
const pay = (
  debt_id: string,
  ym: number,
  amount: number,
  status: DebtPayment['status'] = 'pendiente',
): DebtPayment => ({ id: `p${++seq}`, debt_id, ym, amount, status, concept: '' });

const debt = (id: string, direction: Debt['direction'], total: number): Debt => ({
  id,
  name: id,
  direction,
  total,
  category_id: null,
  recurring_id: null,
  note: '',
  closed: false,
  sort: 0,
});

const carlosPayments = (): DebtPayment[] => [
  pay('carlos', 202512, 20, 'pagado'),
  pay('carlos', 202601, 300, 'perdonado'),
  pay('carlos', 202602, 40, 'pagado'),
  pay('carlos', 202607, -30, 'pagado'),
  pay('carlos', 202706, 270),
];

describe('pagos aplazados (A)', () => {
  it('A1: restos del seed y cuota al mes', () => {
    const s = deferredSummary(seedDeferred, YM);
    const byName = Object.fromEntries(s.rows.map((r) => [r.concept, r]));
    expect(byName.Amazon).toMatchObject({ k: 12, remaining: 0, total: 49.92 });
    expect(byName.Crunchyroll).toMatchObject({ k: 7, remaining: 25 });
    expect(byName.Furbo).toMatchObject({ k: 4, remaining: 25.6 });
    expect(s.remaining).toBe(50.6);
    expect(s.perMonth).toBe(12.36);
  });

  it('A1: los de resto 0 van al final (el resto conserva su orden)', () => {
    const s = deferredSummary(seedDeferred, YM);
    expect(s.rows.map((r) => r.concept)).toEqual(['Furbo', 'Crunchyroll', 'Amazon']);
  });

  it('A2: Furbo antes de empezar tiene las 12 cuotas', () => {
    const r = deferredSummary(seedDeferred, 202608).rows.find((x) => x.concept === 'Furbo');
    expect(r).toMatchObject({ k: 0, remaining: 38.4 });
  });

  it('A3: Amazon empieza un ciclo nuevo en 202701', () => {
    const r = deferredSummary(seedDeferred, 202701).rows.find((x) => x.concept === 'Amazon');
    expect(r).toMatchObject({ k: 1, remaining: 45.76 });
  });

  it('ignora los no aplazados, inactivos o sin cuotas', () => {
    const base = seedDeferred[0]!;
    const s = deferredSummary(
      [
        { ...base, deferred: false },
        { ...base, active: false },
        { ...base, installments: null },
      ],
      YM,
    );
    expect(s.rows).toEqual([]);
    expect(s.remaining).toBe(0);
    expect(s.perMonth).toBe(0);
  });
});

describe('deudas (B)', () => {
  it('B1: Carlos', () => {
    const s = debtSummary(debt('carlos', 'me_deben', 600), carlosPayments(), YM);
    expect(s).toMatchObject({ paid: 330, remaining: 270, planned: 270, overdue: 0, unplanned: 0 });
  });

  it('B2: plantilla BASE con planPayments', () => {
    const plan = planPayments(140, 10, 202601);
    expect(plan).toHaveLength(14);
    expect(plan.every((p) => p.amount === 10 && p.status === 'pendiente')).toBe(true);
    expect(plan[0]!.ym).toBe(202601);
    expect(plan[13]!.ym).toBe(202702);
    const payments = plan.map((p, i) => ({
      ...p,
      id: `b${i}`,
      debt_id: 'base',
      status: i < 12 ? ('pagado' as const) : ('pendiente' as const),
    }));
    const s = debtSummary(debt('base', 'me_deben', 140), payments, YM);
    expect(s.remaining).toBe(20);
    expect(s.planned).toBe(20);
  });

  it('avisos: faltan, sobran y atrasado', () => {
    const d = debt('x', 'me_deben', 100);
    const faltan = debtSummary(d, [pay('x', 202611, 30), pay('x', 202701, 30)], YM);
    expect(faltan.unplanned).toBe(40);
    expect(faltan.overdue).toBe(30);
    const sobran = debtSummary(d, [pay('x', 202701, 70), pay('x', 202702, 50)], YM);
    expect(sobran.unplanned).toBe(-20);
    expect(sobran.overdue).toBe(0);
  });

  it('solo cuenta los abonos de su deuda', () => {
    const s = debtSummary(debt('ana', 'me_deben', 56), carlosPayments(), YM);
    expect(s).toMatchObject({ paid: 0, remaining: 56, planned: 0, unplanned: 56 });
  });
  it('B3: solo se borra una deuda con resto 0 y sin abonos pendientes', () => {
    const carlos = debt('carlos', 'me_deben', 600);
    // Resto 270 con su abono de 270 pendiente.
    expect(canDeleteDebt(carlos, carlosPayments())).toBe(false);
    // Pagado el último abono: resto 0 y nada pendiente.
    const saldada = carlosPayments().map((p) =>
      p.ym === 202706 ? { ...p, status: 'pagado' as const } : p,
    );
    expect(canDeleteDebt(carlos, saldada)).toBe(true);
    // Resto 0 pero con un abono de 0 pendiente.
    expect(canDeleteDebt(carlos, [...saldada, pay('carlos', 202707, 0)])).toBe(false);
    // Sin abonos pendientes, pero con 56 de resto.
    expect(canDeleteDebt(debt('ana', 'me_deben', 56), carlosPayments())).toBe(false);
    // Pago por otra persona saldado: total 0, abono −30 y cobro de 30 (con decimales, r2).
    const lucia = debt('lucia', 'me_deben', 0);
    const luciaPayments = [
      pay('lucia', 202612, -30, 'pagado'),
      pay('lucia', 202701, 10.1, 'pagado'),
      pay('lucia', 202702, 19.9, 'pagado'),
    ];
    expect(canDeleteDebt(lucia, luciaPayments)).toBe(true);
    // Una deuda sin nada (total 0, sin abonos) se puede borrar.
    expect(canDeleteDebt(debt('vacia', 'debo', 0), [])).toBe(true);
  });
});

describe('planPayments', () => {
  it('100 a 30 €/mes: 30, 30, 30, 10', () => {
    expect(planPayments(100, 30, 202612).map((p) => [p.ym, p.amount])).toEqual([
      [202612, 30],
      [202701, 30],
      [202702, 30],
      [202703, 10],
    ]);
  });

  it('céntimos: la suma es exacta', () => {
    const plan = planPayments(10, 3.33, 202612);
    expect(plan.map((p) => p.amount)).toEqual([3.33, 3.33, 3.33, 0.01]);
  });

  it('importe o cuota no positivos: nada', () => {
    expect(planPayments(0, 10, YM)).toEqual([]);
    expect(planPayments(50, 0, YM)).toEqual([]);
  });
});

describe('balance (C)', () => {
  it('C1: F24 = 126,60', () => {
    const debts = [
      debt('carlos', 'me_deben', 600),
      debt('ana', 'me_deben', 56),
      debt('cesar', 'debo', 250),
    ];
    const b = atrasosBalance(seedDeferred, debts, carlosPayments(), YM);
    expect(b).toEqual({ deferred: 50.6, owedToMe: 326, iOwe: 250, balance: 126.6 });
  });
});

describe('debtSyncFor: movimiento ↔ abono (spec 07 §5)', () => {
  const carlos = { direction: 'me_deben' as const };
  const cesar = { direction: 'debo' as const };
  const p = pay('carlos', 202701, 50);
  const mov = (amount: number, status: 'previsto' | 'cobrado' | 'interno') => ({
    amount,
    status,
    debt_payment_id: p.id,
  });

  it('importe del movimiento según el sentido de la deuda', () => {
    expect(debtMovementAmount('me_deben', 50)).toBe(-50);
    expect(debtMovementAmount('debo', 50)).toBe(50);
  });

  it('E2: cobrado por −30 de 50 → se ofrece replanificar', () => {
    expect(debtSyncFor(mov(-30, 'cobrado'), p, carlos)).toEqual({
      kind: 'short',
      paymentId: p.id,
      paid: 30,
      planned: 50,
    });
  });

  it('cobrado o interno por lo planificado → pagado', () => {
    expect(debtSyncFor(mov(-50, 'cobrado'), p, carlos)).toEqual({
      kind: 'paid',
      paymentId: p.id,
      paid: 50,
    });
    expect(debtSyncFor(mov(50, 'interno'), p, cesar)).toMatchObject({ kind: 'paid', paid: 50 });
  });

  it('cobrado por más → pagado con el exceso a descontar', () => {
    expect(debtSyncFor(mov(-70, 'cobrado'), p, carlos)).toEqual({
      kind: 'overpaid',
      paymentId: p.id,
      paid: 70,
    });
  });

  it('previsto con otro importe → cambia el abono pendiente', () => {
    expect(debtSyncFor(mov(-45, 'previsto'), p, carlos)).toEqual({
      kind: 'amount',
      paymentId: p.id,
      amount: 45,
    });
    expect(debtSyncFor(mov(-50, 'previsto'), p, carlos)).toEqual({ kind: 'none' });
  });

  it('sin enlace, sin abono o abono ya pagado → nada', () => {
    expect(debtSyncFor({ ...mov(-30, 'cobrado'), debt_payment_id: null }, p, carlos)).toEqual({
      kind: 'none',
    });
    expect(debtSyncFor(mov(-30, 'cobrado'), undefined, carlos)).toEqual({ kind: 'none' });
    expect(debtSyncFor(mov(-30, 'cobrado'), { ...p, status: 'pagado' }, carlos)).toEqual({
      kind: 'none',
    });
  });
});

describe('ayudas del modal Replanificar', () => {
  it('pendientes posteriores de la misma deuda ("Repartir en los N meses restantes")', () => {
    const ps = [
      pay('x', 202612, 20),
      pay('x', 202701, 20),
      pay('x', 202702, 20, 'pagado'),
      pay('x', 202703, 20),
      pay('otra', 202704, 20),
    ];
    expect(laterPendingCount(ps, ps[0]!.id)).toBe(2);
    expect(laterPendingCount(ps, ps[3]!.id)).toBe(0);
  });

  it('applyReplan: cómo quedan los abonos de la deuda, por mes', () => {
    const ps = [pay('x', 202612, 20), pay('x', 202701, 20), pay('otra', 202612, 5)];
    const after = applyReplan(ps, replan(ps, ps[0]!.id, 0, 'forgive'));
    expect(after.filter((p) => p.debt_id === 'x').map((p) => [p.ym, p.amount, p.status])).toEqual([
      [202612, 0, 'pagado'],
      [202612, 20, 'perdonado'],
      [202701, 20, 'pendiente'],
    ]);
    expect(after).toHaveLength(4);
  });
});

describe('replan (D)', () => {
  const d1 = () => [pay('d', 202612, 20), pay('d', 202701, 20), pay('d', 202702, 20)];
  const apply = (
    payments: DebtPayment[],
    r: ReturnType<typeof replan>,
  ): Omit<DebtPayment, 'id'>[] => {
    const upd = new Map(r.updated.map((p) => [p.id, p]));
    return [
      ...payments.filter((p) => !r.deletedIds.includes(p.id)).map((p) => upd.get(p.id) ?? p),
      ...r.created,
    ];
  };
  const remaining = (ps: Omit<DebtPayment, 'id'>[], total: number) =>
    debtSummary(
      { ...debt('d', 'me_deben', total) },
      ps.map((p, i) => ({ ...p, id: `r${i}` })),
      YM,
    ).remaining;

  it('D1: no ha pagado → mes extra al final', () => {
    const ps = d1();
    const r = replan(ps, ps[0]!.id, 0, 'extra');
    expect(r.updated).toEqual([{ ...ps[0], status: 'pagado', amount: 0 }]);
    expect(r.created).toEqual([
      { debt_id: 'd', ym: 202703, amount: 20, status: 'pendiente', concept: '' },
    ]);
    expect(r.deletedIds).toEqual([]);
    expect(remaining(apply(ps, r), 60)).toBe(60);
  });

  it('D2: no ha pagado → repartir', () => {
    const ps = d1();
    const r = replan(ps, ps[0]!.id, 0, 'spread');
    const after = apply(ps, r);
    expect(after.map((p) => [p.ym, p.amount, p.status])).toEqual([
      [202612, 0, 'pagado'],
      [202701, 30, 'pendiente'],
      [202702, 30, 'pendiente'],
    ]);
    expect(r.created).toEqual([]);
  });

  it('D3: pagó 10 de 20 → repartir', () => {
    const ps = d1();
    const after = apply(ps, replan(ps, ps[0]!.id, 10, 'spread'));
    expect(after.map((p) => p.amount)).toEqual([10, 25, 25]);
    expect(remaining(after, 60)).toBe(50);
  });

  it('D4: repartir 25 entre 3 → 33,33 · 33,33 · 33,34', () => {
    const ps = [202612, 202701, 202702, 202703].map((ym) => pay('d', ym, 25));
    const after = apply(ps, replan(ps, ps[0]!.id, 0, 'spread'));
    expect(after.slice(1).map((p) => p.amount)).toEqual([33.33, 33.33, 33.34]);
  });

  it('D5: no ha pagado → perdonar', () => {
    const ps = d1();
    const r = replan(ps, ps[0]!.id, 0, 'forgive');
    expect(r.created).toEqual([
      { debt_id: 'd', ym: 202612, amount: 20, status: 'perdonado', concept: '' },
    ]);
    expect(remaining(apply(ps, r), 60)).toBe(40);
  });

  it('repartir sin posteriores hace lo mismo que mes extra', () => {
    const ps = d1();
    const r = replan(ps, ps[2]!.id, 5, 'spread');
    expect(r.created).toEqual([
      { debt_id: 'd', ym: 202703, amount: 15, status: 'pendiente', concept: '' },
    ]);
  });

  it('pagó justo lo planificado: solo se marca pagado', () => {
    const ps = d1();
    const r = replan(ps, ps[0]!.id, 20, 'extra');
    expect(r).toEqual({
      updated: [{ ...ps[0], status: 'pagado' }],
      created: [],
      deletedIds: [],
    });
  });

  it('pagó de más: descuenta desde el último y borra los que llegan a 0', () => {
    const ps = d1();
    const r = replan(ps, ps[0]!.id, 45, 'extra');
    expect(r.deletedIds).toEqual([ps[2]!.id]);
    expect(r.created).toEqual([]);
    const after = apply(ps, r);
    expect(after.map((p) => [p.ym, p.amount, p.status])).toEqual([
      [202612, 45, 'pagado'],
      [202701, 15, 'pendiente'],
    ]);
  });

  it('pagó más que todo lo pendiente: no deja negativos', () => {
    const ps = d1();
    const r = replan(ps, ps[0]!.id, 100, 'spread');
    expect(r.deletedIds).toEqual([ps[2]!.id, ps[1]!.id]);
    expect(r.updated).toEqual([{ ...ps[0], status: 'pagado', amount: 100 }]);
  });

  it('no toca abonos de otras deudas', () => {
    const ps = [...d1(), pay('otra', 202705, 50)];
    const r = replan(ps, ps[0]!.id, 0, 'extra');
    expect(r.created[0]!.ym).toBe(202703);
  });

  it('abono inexistente: error', () => {
    expect(() => replan(d1(), 'nope', 0, 'extra')).toThrow();
  });
});
