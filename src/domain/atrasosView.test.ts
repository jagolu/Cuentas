import { describe, expect, it } from 'vitest';
import type { Debt, DebtPayment } from './atrasos';
import {
  addableToMonth,
  debtPaymentMovement,
  defaultPlanStart,
  emptyDebtForm,
  debtToForm,
  groupDebts,
  paidAction,
  parseDebtForm,
  parseJarLinkForm,
  parsePaidAmount,
  parsePaymentForm,
  parsePlanForm,
  paymentToForm,
  paymentView,
} from './atrasosView';
import type { Month } from './types';

const YM = 202612;

const debt = (over: Partial<Debt> & Pick<Debt, 'id'>): Debt => ({
  name: over.id,
  direction: 'me_deben',
  total: 100,
  category_id: 'ajustes',
  recurring_id: null,
  note: '',
  closed: false,
  sort: 0,
  ...over,
});

let seq = 0;
const pay = (
  debt_id: string,
  ym: number,
  amount: number,
  status: DebtPayment['status'] = 'pendiente',
): DebtPayment => ({ id: `p${++seq}`, debt_id, ym, amount, status, concept: '' });

const month = (ym: number, closed = false): Month => ({
  id: `m${ym}`,
  ym,
  base_income: 0,
  savings: 0,
  carry_over: 0,
  closed,
  first_movement_id: null,
});

describe('paymentView: chip de estado del abono', () => {
  it('un pendiente de un mes pasado está atrasado; el del mes actual no', () => {
    expect(paymentView(pay('c', 202611, 20), YM)).toBe('atrasado');
    expect(paymentView(pay('c', 202612, 20), YM)).toBe('pendiente');
    expect(paymentView(pay('c', 202701, 20), YM)).toBe('pendiente');
  });
  it('pagado y perdonado no se atrasan', () => {
    expect(paymentView(pay('c', 202601, 20, 'pagado'), YM)).toBe('pagado');
    expect(paymentView(pay('c', 202601, 20, 'perdonado'), YM)).toBe('perdonado');
  });
});

describe('paidAction: botón "Pagado"', () => {
  it('lo planificado → pagado; más → descontar de los siguientes; menos → replanificar', () => {
    expect(paidAction(20, 20)).toBe('paid');
    expect(paidAction(20, 25)).toBe('overpaid');
    expect(paidAction(20, 10)).toBe('short');
    expect(paidAction(20, 0)).toBe('short');
  });
  it('compara con céntimos redondeados', () => {
    expect(paidAction(0.3, 0.1 + 0.2)).toBe('paid');
  });
});

describe('parsePaidAmount', () => {
  it('acepta 0 y formato es-ES; rechaza vacío y negativos', () => {
    expect(parsePaidAmount('12,50')).toEqual({ ok: true, value: 12.5 });
    expect(parsePaidAmount('0')).toEqual({ ok: true, value: 0 });
    expect(parsePaidAmount('')).toEqual({ ok: false, error: 'Escribe un importe.' });
    expect(parsePaidAmount('-5')).toEqual({ ok: false, error: 'No puede ser negativo.' });
  });
});

describe('addableToMonth: "Añadir al mes"', () => {
  const carlos = debt({ id: 'c' });
  const months = [month(202612), month(202611, true)];

  it('solo pendientes de meses abiertos (no cerrados) sin movimiento', () => {
    const a = pay('c', 202612, 50);
    const linked = pay('c', 202612, 10);
    const inClosed = pay('c', 202611, 20);
    const notOpened = pay('c', 202701, 20);
    const paid = pay('c', 202612, 5, 'pagado');
    const out = addableToMonth(carlos, [a, linked, inClosed, notOpened, paid], months, [linked.id]);
    expect(out.map((x) => [x.payment.id, x.month.id])).toEqual([[a.id, 'm202612']]);
  });

  it('nada si la deuda no tiene categoría o está cerrada', () => {
    const a = pay('c', 202612, 50);
    expect(addableToMonth({ ...carlos, category_id: null }, [a], months, [])).toEqual([]);
    expect(addableToMonth({ ...carlos, closed: true }, [a], months, [])).toEqual([]);
  });

  it('ignora abonos de otras deudas', () => {
    expect(addableToMonth(carlos, [pay('ana', 202612, 5)], months, [])).toEqual([]);
  });
});

describe('debtPaymentMovement: el previsto que crea "Añadir al mes" (casos E)', () => {
  it('E1: me deben 50 → previsto −50 "Carlos (abono)" el día 1, enlazado', () => {
    const p = pay('c', 202701, 50);
    const m = debtPaymentMovement(debt({ id: 'c', name: 'Carlos' }), p, month(202701));
    expect(m).toEqual({
      month_id: 'm202701',
      category_id: 'ajustes',
      date: '2027-01-01',
      amount: -50,
      concept: 'Carlos (abono)',
      status: 'previsto',
      recurring_id: null,
      debt_payment_id: p.id,
    });
  });
  it('E3: debo 50 → previsto +50 (gasto) con el concepto del abono', () => {
    const p = { ...pay('ce', 202701, 50), concept: 'Préstamo' };
    const m = debtPaymentMovement(
      debt({ id: 'ce', name: 'César', direction: 'debo' }),
      p,
      month(202701),
    );
    expect(m.amount).toBe(50);
    expect(m.concept).toBe('Préstamo');
  });
  it('falla sin categoría', () => {
    expect(() =>
      debtPaymentMovement(debt({ id: 'c', category_id: null }), pay('c', 202701, 5), month(202701)),
    ).toThrow();
  });
});

describe('groupDebts: Te deben / Debes / Saldadas (caso C1)', () => {
  const carlos = debt({ id: 'carlos', name: 'Carlos', total: 600 });
  const ana = debt({ id: 'ana', name: 'Ana', total: 56, sort: 1 });
  const cesar = debt({ id: 'cesar', name: 'César', direction: 'debo', total: 250 });
  const old = debt({ id: 'old', name: 'Viejo', total: 10, closed: true });
  const payments = [
    pay('carlos', 202512, 20, 'pagado'),
    pay('carlos', 202601, 300, 'perdonado'),
    pay('carlos', 202602, 40, 'pagado'),
    pay('carlos', 202607, -30, 'pagado'),
    pay('carlos', 202706, 270),
    pay('old', 202601, 10, 'pagado'),
  ];

  it('reparte por sentido, deja las cerradas aparte y calcula resto y si hay abonos', () => {
    const g = groupDebts([cesar, ana, old, carlos], payments, YM);
    expect(g.owedToMe.map((r) => [r.debt.name, r.summary.remaining, r.paymentCount])).toEqual([
      ['Carlos', 270, 5],
      ['Ana', 56, 0],
    ]);
    expect(g.iOwe.map((r) => [r.debt.name, r.summary.remaining])).toEqual([['César', 250]]);
    expect(g.settled.map((r) => r.debt.name)).toEqual(['Viejo']);
    expect(g.owedToMe[0]?.summary.paid).toBe(330);
  });
});

describe('defaultPlanStart', () => {
  it('sin abonos o con el último en el pasado: el mes actual', () => {
    expect(defaultPlanStart([], 'c', YM)).toBe(YM);
    expect(defaultPlanStart([pay('c', 202605, 10)], 'c', YM)).toBe(YM);
  });
  it('si hay abonos en el futuro: el mes siguiente al último', () => {
    expect(defaultPlanStart([pay('c', 202702, 10), pay('x', 202812, 1)], 'c', YM)).toBe(202703);
  });
});

describe('parsePlanForm: "Planificar cuotas"', () => {
  it('B2: 140 a 10 €/mes desde 202601 → 14 abonos', () => {
    const r = parsePlanForm({ installment: '10', start_ym: '2026-01' }, 140);
    expect(r.ok && r.value.length).toBe(14);
  });
  it('100 a 30 €/mes → 30, 30, 30, 10 en meses seguidos', () => {
    const r = parsePlanForm({ installment: '30', start_ym: '2026-12' }, 100);
    expect(r.ok && r.value.map((p) => [p.ym, p.amount])).toEqual([
      [202612, 30],
      [202701, 30],
      [202702, 30],
      [202703, 10],
    ]);
  });
  it('errores: cuota vacía o 0, mes vacío, nada por planificar', () => {
    const r = parsePlanForm({ installment: '0', start_ym: '' }, 100);
    expect(r.ok ? null : r.errors).toEqual({
      installment: 'La cuota tiene que ser mayor que 0.',
      start_ym: 'Elige el mes de inicio.',
    });
    const none = parsePlanForm({ installment: '10', start_ym: '2026-12' }, 0);
    expect(none.ok ? null : none.errors).toEqual({ installment: 'No queda nada por planificar.' });
  });
});

describe('parseDebtForm: nueva deuda y editar', () => {
  it('por defecto "Me deben", sin categoría y sin planificar', () => {
    expect(emptyDebtForm(YM)).toEqual({
      name: '',
      direction: 'me_deben',
      total: '',
      category_id: '',
      note: '',
      plan: false,
      installment: '',
      start_ym: '2026-12',
      jar: false,
      recurring_id: '',
      first_ym: '2026-12',
    });
  });

  it('Ana 56 sin planificar', () => {
    const r = parseDebtForm({ ...emptyDebtForm(YM), name: ' Ana ', total: '56' }, []);
    expect(r).toEqual({
      ok: true,
      value: {
        debt: { name: 'Ana', direction: 'me_deben', total: 56, category_id: null, note: '' },
        plan: [],
        jar: null,
      },
    });
  });

  it('BASE 140 con "Planificar cuotas" de 10 → 14 abonos', () => {
    const r = parseDebtForm(
      {
        ...emptyDebtForm(YM),
        name: 'Base',
        total: '140',
        category_id: 'ajustes',
        plan: true,
        installment: '10',
        start_ym: '2026-01',
      },
      [],
    );
    expect(r.ok && r.value.plan.length).toBe(14);
    expect(r.ok && r.value.debt.category_id).toBe('ajustes');
  });

  it('"Debo" pagado con una hucha (spec 07 §9.1): sin categoría y sin planificar', () => {
    const r = parseDebtForm(
      {
        ...emptyDebtForm(YM),
        name: 'César',
        direction: 'debo',
        total: '250',
        category_id: 'ajustes',
        plan: true,
        installment: '10',
        jar: true,
        recurring_id: 'jar',
        first_ym: '2027-01',
      },
      [],
    );
    expect(r).toEqual({
      ok: true,
      value: {
        debt: { name: 'César', direction: 'debo', total: 250, category_id: null, note: '' },
        plan: [],
        jar: { recurringId: 'jar', firstYm: 202701 },
      },
    });
    const missing = parseDebtForm(
      {
        ...emptyDebtForm(YM),
        name: 'César',
        direction: 'debo',
        total: '250',
        jar: true,
        first_ym: '',
      },
      [],
    );
    expect(missing.ok ? null : missing.errors).toEqual({
      recurring_id: 'Elige una hucha activa con cuotas.',
      first_ym: 'Elige el mes.',
    });
    // Con "Me deben" la hucha no cuenta.
    const owed = parseDebtForm(
      { ...emptyDebtForm(YM), name: 'Ana', total: '56', jar: true, recurring_id: 'jar' },
      [],
    );
    expect(owed.ok && owed.value.jar).toBeNull();
  });

  it('parseJarLinkForm: hucha y primera cuota', () => {
    expect(parseJarLinkForm({ recurring_id: 'jar', first_ym: '2026-11' })).toEqual({
      ok: true,
      value: { recurringId: 'jar', firstYm: 202611 },
    });
    const r = parseJarLinkForm({ recurring_id: '', first_ym: '' });
    expect(r.ok ? null : r.errors).toEqual({
      recurring_id: 'Elige una hucha activa con cuotas.',
      first_ym: 'Elige el mes.',
    });
  });

  it('errores: sin nombre, total ≤ 0, nombre repetido (no cuenta la propia)', () => {
    const empty = parseDebtForm({ ...emptyDebtForm(YM), total: '0' }, []);
    expect(empty.ok ? null : empty.errors).toEqual({
      name: 'Escribe un nombre.',
      total: 'El total tiene que ser mayor que 0.',
    });
    const carlos = debt({ id: 'c', name: 'Carlos' });
    const dup = parseDebtForm({ ...emptyDebtForm(YM), name: 'carlos', total: '5' }, [carlos]);
    expect(dup.ok ? null : dup.errors).toEqual({ name: 'Ya hay una deuda con ese nombre.' });
    expect(parseDebtForm({ ...debtToForm(carlos, YM) }, [carlos], 'c').ok).toBe(true);
  });

  it('al editar, el total puede ser 0 (deuda creada desde un pago por otra persona)', () => {
    const carlos = debt({ id: 'c', name: 'Carlos', total: 0 });
    const zero = parseDebtForm({ ...debtToForm(carlos, YM) }, [carlos], 'c');
    expect(zero.ok && zero.value.debt.total).toBe(0);
    const negative = parseDebtForm({ ...debtToForm(carlos, YM), total: '-5' }, [carlos], 'c');
    expect(negative.ok ? null : negative.errors).toEqual({
      total: 'El total no puede ser negativo.',
    });
  });

  it('al editar no se planifica', () => {
    const carlos = debt({ id: 'c', name: 'Carlos', total: 600 });
    const r = parseDebtForm(
      { ...debtToForm(carlos, YM), plan: true, installment: '10' },
      [carlos],
      'c',
    );
    expect(r.ok && r.value.plan).toEqual([]);
  });
});

describe('parsePaymentForm: "+ Abono" y "Editar"', () => {
  it('admite importes negativos (un regalo aumenta la deuda)', () => {
    const r = parsePaymentForm({ ym: '2026-07', amount: '-30', concept: ' Regalo cumple ' });
    expect(r).toEqual({ ok: true, value: { ym: 202607, amount: -30, concept: 'Regalo cumple' } });
  });
  it('rechaza 0, vacío y sin mes', () => {
    const r = parsePaymentForm({ ym: '', amount: '0', concept: '' });
    expect(r.ok ? null : r.errors).toEqual({
      ym: 'Elige el mes.',
      amount: 'El importe no puede ser 0.',
    });
  });
  it('paymentToForm vuelve a dar lo mismo', () => {
    const p = { ...pay('c', 202706, 270), concept: 'x' };
    expect(parsePaymentForm(paymentToForm(p))).toEqual({
      ok: true,
      value: { ym: 202706, amount: 270, concept: 'x' },
    });
  });
});
