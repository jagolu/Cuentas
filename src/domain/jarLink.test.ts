// Deuda pagada con una hucha: casos G de la spec 07 §9.6 (ym = 202612; César `debo` 250).
import { describe, expect, it } from 'vitest';
import type { Debt, DebtPayment } from './atrasos';
import { debtSummary } from './atrasos';
import {
  debtOfJar,
  jarLinkError,
  jarLinksInPlan,
  jarOptions,
  jarPlanTotals,
  jarUnlinkMovementIds,
  openMonthPaymentUpdates,
  planJarLink,
} from './jarLink';
import type { JarMovement } from './jarLink';
import { planNewMonth } from './openMonth';
import { previewPlan } from './preview';
import type { Category, Month, Recurring } from './types';

const cesar = (extra: Partial<Debt> = {}): Debt => ({
  id: 'cesar',
  name: 'César',
  direction: 'debo',
  total: 250,
  category_id: null,
  recurring_id: null,
  note: '',
  closed: false,
  sort: 0,
  ...extra,
});

const jar = (extra: Partial<Recurring> = {}): Recurring => ({
  id: 'jar',
  category_id: 'ahorro',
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
  ...extra,
});

const pay = (
  id: string,
  ym: number,
  amount: number,
  status: DebtPayment['status'] = 'pendiente',
  debt_id = 'cesar',
): DebtPayment => ({ id, debt_id, ym, amount, status, concept: '' });

const month = (ym: number): Pick<Month, 'id' | 'ym'> => ({ id: `m${ym}`, ym });

const mov = (
  id: string,
  ym: number,
  status: JarMovement['status'],
  extra: Partial<JarMovement> = {},
): JarMovement => ({
  id,
  month_id: `m${ym}`,
  amount: 25,
  status,
  recurring_id: 'jar',
  debt_payment_id: null,
  covers_movement_id: null,
  ...extra,
});

const ids = () => {
  let n = 0;
  return () => `n${++n}`;
};

const link = (
  extra: Partial<Parameters<typeof planJarLink>[0]> = {},
): ReturnType<typeof planJarLink> =>
  planJarLink({
    debt: cesar(),
    payments: [],
    jar: jar(),
    movements: [],
    months: [],
    firstYm: 202701,
    newId: ids(),
    ...extra,
  });

describe('enlazar una deuda con una hucha (§9.1)', () => {
  it('G1: 10 abonos pendientes de 25 de 202701 a 202710, sin aviso', () => {
    const plan = link();
    expect(plan.created.map((p) => [p.ym, p.amount, p.status])).toEqual(
      [202701, 202702, 202703, 202704, 202705, 202706, 202707, 202708, 202709, 202710].map((ym) => [
        ym,
        25,
        'pendiente',
      ]),
    );
    expect(plan.created.every((p) => p.debt_id === 'cesar')).toBe(true);
    expect(plan.links).toEqual([]);
    expect(plan.deletedPaymentIds).toEqual([]);
    expect(plan.unplanned).toBe(0);
    const s = debtSummary(cesar(), plan.created, 202612);
    expect(s.planned).toBe(250);
    expect(s.remaining).toBe(250);
    expect(jarPlanTotals(plan)).toEqual({ count: 10, total: 250, from: 202701, to: 202710 });
  });

  it('G5: meses abiertos con cuotas cobradas y prevista; 202610 no cuenta', () => {
    const plan = link({
      months: [month(202610), month(202611), month(202612)],
      movements: [
        mov('q10', 202610, 'cobrado'),
        mov('q11', 202611, 'cobrado'),
        mov('q12', 202612, 'previsto'),
      ],
      firstYm: 202611,
    });
    expect(plan.created.map((p) => [p.ym, p.amount, p.status])).toEqual([
      [202611, 25, 'pagado'],
      [202612, 25, 'pendiente'],
      ...[202701, 202702, 202703, 202704, 202705, 202706, 202707, 202708].map((ym) => [
        ym,
        25,
        'pendiente',
      ]),
    ]);
    expect(plan.links).toEqual([
      { movement_id: 'q11', payment_id: plan.created[0]!.id },
      { movement_id: 'q12', payment_id: plan.created[1]!.id },
    ]);
    const s = debtSummary(cesar(), plan.created, 202612);
    expect(s.remaining).toBe(225);
    expect(s.planned).toBe(225);
    expect(plan.unplanned).toBe(0);
  });

  it('una cuota interna también nace pagada, con el importe de esa cuota', () => {
    const plan = link({
      months: [month(202701)],
      movements: [mov('q1', 202701, 'interno', { amount: 20 })],
    });
    expect(plan.created[0]).toMatchObject({ ym: 202701, amount: 20, status: 'pagado' });
    // 20 + 9 × 25 = 245 no llega a 250: hace falta un abono más.
    expect(plan.created).toHaveLength(11);
    expect(plan.unplanned).toBe(-20);
  });

  it('un mes abierto sin la cuota deja el abono pendiente y sin enlace', () => {
    const plan = link({ months: [month(202701)], movements: [] });
    expect(plan.created[0]).toMatchObject({ ym: 202701, status: 'pendiente' });
    expect(plan.links).toEqual([]);
  });

  it('G6: cuota 30 → 9 abonos (270) y "Sobran 20 € planificados"', () => {
    const plan = link({ jar: jar({ amount: 30 }) });
    expect(plan.created).toHaveLength(9);
    expect(plan.created.every((p) => p.amount === 30)).toBe(true);
    expect(jarPlanTotals(plan).total).toBe(270);
    expect(plan.unplanned).toBe(-20);
  });

  it('G8: se sustituyen los pendientes (y sus previstos "(abono)"); el pagado se queda', () => {
    const payments = [
      pay('a50', 202611, 50, 'pagado'),
      pay('a100', 202701, 100),
      pay('b100', 202702, 100),
      pay('otro', 202701, 10, 'pendiente', 'carlos'),
    ];
    const plan = link({
      payments,
      months: [month(202701)],
      movements: [
        // Previsto "(abono)" del pendiente de 202701: se borra con él.
        mov('abono', 202701, 'previsto', { recurring_id: null, debt_payment_id: 'a100' }),
        // Cuota de la hucha en 202701, sin enlace: se enlaza.
        mov('q1', 202701, 'previsto'),
      ],
    });
    expect(plan.deletedPaymentIds).toEqual(['a100', 'b100']);
    expect(plan.deletedMovementIds).toEqual(['abono']);
    expect(plan.created).toHaveLength(8);
    expect(plan.created.map((p) => p.ym)).toEqual([
      202701, 202702, 202703, 202704, 202705, 202706, 202707, 202708,
    ]);
    expect(plan.links).toEqual([{ movement_id: 'q1', payment_id: plan.created[0]!.id }]);
    expect(plan.unplanned).toBe(0);
  });

  it('salta el mes cuya cuota ya paga un abono que se queda', () => {
    const payments = [pay('ya', 202701, 25, 'pagado')];
    const plan = link({
      payments,
      months: [month(202701)],
      movements: [mov('q1', 202701, 'cobrado', { debt_payment_id: 'ya' })],
    });
    expect(plan.created[0]!.ym).toBe(202702);
    expect(plan.created).toHaveLength(9);
    expect(plan.links).toEqual([]);
    expect(plan.unplanned).toBe(0);
  });

  it('con el resto ya pagado no crea abonos', () => {
    const plan = link({ payments: [pay('todo', 202611, 250, 'pagado')] });
    expect(plan.created).toEqual([]);
    expect(plan.unplanned).toBe(0);
  });

  it('ignora movimientos de otros recurrentes y compensaciones', () => {
    const plan = link({
      months: [month(202701)],
      movements: [
        mov('otra', 202701, 'cobrado', { recurring_id: 'otra' }),
        mov('k', 202701, 'interno', { covers_movement_id: 'g' }),
      ],
    });
    expect(plan.links).toEqual([]);
    expect(plan.created[0]!.status).toBe('pendiente');
  });
});

describe('validar el enlace (§9.5, G10)', () => {
  const debts = [cesar(), cesar({ id: 'ana', name: 'Ana ', recurring_id: 'jar' })];

  it('solo deudas "debo"', () => {
    expect(jarLinkError(cesar({ direction: 'me_deben' }), jar(), [])).toBe(
      'Solo se puede pagar con una hucha lo que debes.',
    );
  });

  it('la hucha tiene que estar activa, con cuotas y no aplazada', () => {
    const msg = 'Elige una hucha activa con cuotas.';
    expect(jarLinkError(cesar(), undefined, [])).toBe(msg);
    expect(jarLinkError(cesar(), jar({ deferred: true }), [])).toBe(msg);
    expect(jarLinkError(cesar(), jar({ active: false }), [])).toBe(msg);
    expect(jarLinkError(cesar(), jar({ installments: null }), [])).toBe(msg);
    expect(jarLinkError(cesar(), jar({ amount: 0 }), [])).toBe(msg);
  });

  it('una hucha paga como mucho una deuda', () => {
    expect(jarLinkError(cesar(), jar(), debts)).toBe('Esa hucha ya paga la deuda «Ana».');
    expect(jarLinkError(cesar({ id: 'ana' }), jar(), debts)).toBeNull();
    expect(jarLinkError(cesar(), jar({ id: 'libre' }), debts)).toBeNull();
  });

  it('jarOptions: solo huchas válidas y libres; debtOfJar encuentra la deuda', () => {
    const recs = [
      jar(),
      jar({ id: 'libre' }),
      jar({ id: 'aplazada', deferred: true }),
      jar({ id: 'mensual', installments: null }),
    ];
    expect(jarOptions(recs, debts, 'cesar').map((r) => r.id)).toEqual(['libre']);
    expect(jarOptions(recs, debts, 'ana').map((r) => r.id)).toEqual(['jar', 'libre']);
    expect(jarOptions(recs, debts, null).map((r) => r.id)).toEqual(['libre']);
    expect(debtOfJar(debts, 'jar')?.id).toBe('ana');
    expect(debtOfJar(debts, 'libre')).toBeUndefined();
  });
});

describe('dejar de pagar con la hucha (§9.4, G11)', () => {
  it('solo las cuotas previstas de la hucha enlazadas a sus abonos pierden el enlace', () => {
    const payments = [
      pay('a1', 202701, 25),
      pay('a0', 202612, 25, 'pagado'),
      pay('x', 202701, 5, 'pendiente', 'otra'),
    ];
    const movements = [
      mov('q1', 202701, 'previsto', { debt_payment_id: 'a1' }),
      mov('q0', 202612, 'cobrado', { debt_payment_id: 'a0' }),
      mov('otra', 202701, 'previsto', { debt_payment_id: 'x' }),
    ];
    expect(jarUnlinkMovementIds(cesar({ recurring_id: 'jar' }), payments, movements)).toEqual([
      'q1',
    ]);
    expect(jarUnlinkMovementIds(cesar(), payments, movements)).toEqual([]);
  });
});

describe('abrir un mes con la hucha enlazada (§9.2)', () => {
  const categories: Category[] = [
    {
      id: 'ahorro',
      name: 'Ahorro',
      grp: 'fijo',
      budget: 0,
      pool: null,
      external: false,
      sort: 0,
      active: true,
      month_id: null,
    },
  ];
  const linked = cesar({ recurring_id: 'jar' });
  const payments = [
    pay('a202701', 202701, 25),
    pay('a202702', 202702, 25),
    pay('a202701b', 202701, 25),
  ];
  const plan = (status: Recurring['initial_status'] = 'previsto', debt = linked) =>
    planNewMonth({
      ym: 202701,
      settings: { base_income: 0, savings_default: 0 },
      categories,
      recurring: [jar({ initial_status: status })],
      debts: [debt],
      debtPayments: payments,
    });

  it('G2: la cuota sale prevista con el abono del mes (el más antiguo) y sin "(abono)"', () => {
    const { movements } = plan();
    expect(movements).toEqual([
      {
        category_id: 'ahorro',
        date: '2027-01-01',
        amount: 25,
        concept: 'Préstamo César (1/10)',
        status: 'previsto',
        recurring_id: 'jar',
        debt_payment_id: 'a202701',
      },
    ]);
    expect(openMonthPaymentUpdates(movements)).toEqual([
      { id: 'a202701', amount: 25, status: 'pendiente' },
    ]);
  });

  it('G7: la hucha nace interna → el abono pasa a pagado al abrir', () => {
    const { movements } = plan('interno');
    expect(movements[0]).toMatchObject({ status: 'interno', debt_payment_id: 'a202701' });
    expect(openMonthPaymentUpdates(movements)).toEqual([
      { id: 'a202701', amount: 25, status: 'pagado' },
    ]);
  });

  it('una deuda cerrada no enlaza la cuota', () => {
    const { movements } = plan('previsto', cesar({ recurring_id: 'jar', closed: true }));
    expect(movements[0]!.debt_payment_id).toBeNull();
    expect(openMonthPaymentUpdates(movements)).toEqual([]);
  });

  it('G11: sin hucha enlazada la cuota sale sin enlace', () => {
    const { movements } = plan('previsto', cesar());
    expect(movements).toHaveLength(1);
    expect(movements[0]!.debt_payment_id).toBeNull();
  });

  it('una deuda con hucha no crea el previsto "(abono)" aunque tuviera categoría', () => {
    const { movements } = plan('previsto', cesar({ recurring_id: 'jar', category_id: 'ahorro' }));
    expect(movements).toHaveLength(1);
    expect(movements[0]!.recurring_id).toBe('jar');
  });

  it('los previstos "(abono)" no cambian sus abonos al abrir', () => {
    expect(
      openMonthPaymentUpdates([
        { amount: -50, status: 'previsto', recurring_id: null, debt_payment_id: 'p' },
      ]),
    ).toEqual([]);
  });

  it('vista previa: la cuota cuenta como recurrente y lleva el nombre de la deuda', () => {
    const p = plan();
    const preview = previewPlan(p, categories);
    expect(preview.recurringCount).toBe(1);
    expect(preview.debtCount).toBe(0);
    expect(jarLinksInPlan(p.movements, [linked], payments)).toEqual([
      { concept: 'Préstamo César (1/10)', amount: 25, debtName: 'César' },
    ]);
  });
});
