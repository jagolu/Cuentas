// Spec 07 §8.8–§8.9: «Me lo ha pagado».
import { describe, expect, it } from 'vitest';
import type { DebtPayment } from './atrasos';
import {
  coversLockError,
  isRepaid,
  paymentMovementId,
  planRepay,
  planUndoRepay,
  repaidWhen,
  repayDefaultCategory,
  repayGroupName,
  repayPieceEditError,
  repayPieceOf,
  repayPreview,
  repayTarget,
  unrepaidParts,
} from './coverRepay';
import type { RepayInput } from './coverRepay';

const hoy = new Date(2026, 11, 24);
const dic = { id: 'm12', ym: 202612, closed: false };
const ene = { id: 'm01', ym: 202701, closed: false };
const carlos = { id: 'carlos', name: 'Carlos' };
const ana = { id: 'ana', name: 'Ana' };
// Partida de §8.9: G "Cena" 100 del 05/12 con Carlos 50 → K −50 interno y A −50 pagado.
const k = {
  id: 'k',
  month_id: 'm12',
  category_id: 'comer',
  date: '2026-12-05',
  amount: -50,
  status: 'interno' as const,
  covers_movement_id: 'g',
  debt_payment_id: 'a',
};
const a: DebtPayment = {
  id: 'a',
  debt_id: 'carlos',
  ym: 202612,
  amount: -50,
  status: 'pagado',
  concept: 'Cena',
};
const categories = [
  { id: 'comer', month_id: null, active: true },
  { id: 'viaje', month_id: 'm12', active: true },
];

const input = (patch: Partial<RepayInput> = {}): RepayInput => ({
  cover: k,
  payment: a,
  debt: carlos,
  payments: [a],
  months: [dic, ene],
  categories,
  date: '2026-12-21',
  categoryId: null,
  ...patch,
});

describe('repayTarget: el camino sale del mes de la fecha del pago', () => {
  it('mismo mes que el gasto', () => {
    expect(repayTarget('2026-12-21', dic, [dic, ene], k.date, hoy)).toEqual({
      ok: true,
      target: { kind: 'same', month: dic },
    });
  });

  it('mes posterior abierto, aunque el del gasto siga abierto', () => {
    expect(repayTarget('2027-01-05', dic, [dic, ene], k.date, hoy)).toEqual({
      ok: true,
      target: { kind: 'later', month: ene },
    });
  });

  it('R9: antes del gasto, mes sin abrir o mes cerrado', () => {
    expect(repayTarget('2026-11-30', dic, [dic, ene], k.date, hoy)).toEqual({
      ok: false,
      error: 'No puede ser antes de diciembre 2026, el mes del gasto.',
    });
    expect(repayTarget('2027-02-03', dic, [dic, ene], k.date, hoy)).toEqual({
      ok: false,
      error: 'Abre antes febrero 2027.',
    });
    const closed = { ...dic, closed: true };
    expect(repayTarget('2026-12-21', closed, [closed, ene], k.date, hoy)).toEqual({
      ok: false,
      error: 'diciembre 2026 está cerrado.',
    });
    expect(repayTarget('', dic, [dic], k.date, hoy)).toEqual({
      ok: false,
      error: 'Escribe la fecha del pago.',
    });
  });
});

describe('R13: gasto en un mes abierto por adelantado (enero, el 24/12)', () => {
  const kEne = { ...k, month_id: 'm01', date: '2026-12-24' };

  it('pagado el 24/12: K de enero pasa a cobrado con esa fecha y R es de enero', () => {
    const result = planRepay(input({ cover: kEne, date: '2026-12-24' }), hoy);
    expect(result.ok && result.plan).toMatchObject({
      kind: 'same',
      coverId: 'k',
      date: '2026-12-24',
      repayment: { ym: 202701, amount: 50, repays_payment_id: 'a' },
    });
  });

  it('vale aunque diciembre esté cerrado; con enero cerrado, no', () => {
    const closedDic = { ...dic, closed: true };
    expect(repayTarget('2026-12-24', ene, [closedDic, ene], kEne.date, hoy).ok).toBe(true);
    const closedEne = { ...ene, closed: true };
    expect(repayTarget('2026-12-24', closedEne, [dic, closedEne], kEne.date, hoy)).toEqual({
      ok: false,
      error: 'enero 2027 está cerrado.',
    });
  });

  it('noviembre no vale', () => {
    expect(repayTarget('2026-11-30', ene, [dic, ene], kEne.date, hoy)).toEqual({
      ok: false,
      error: 'No puede ser antes de diciembre 2026.',
    });
  });

  it('ya en enero: vale diciembre solo si el gasto es de diciembre', () => {
    const later = new Date(2027, 0, 5);
    expect(repayTarget('2026-12-28', ene, [dic, ene], '2026-12-24', later).ok).toBe(true);
    expect(repayTarget('2026-12-28', ene, [dic, ene], '2027-01-03', later)).toEqual({
      ok: false,
      error: 'No puede ser antes de enero 2027, el mes del gasto.',
    });
  });
});

describe('planRepay', () => {
  it('R1: en el mismo mes, K pasa a cobrado y R +50 devuelve A', () => {
    expect(planRepay(input())).toEqual({
      ok: true,
      plan: {
        kind: 'same',
        coverId: 'k',
        date: '2026-12-21',
        repayment: {
          debt_id: 'carlos',
          ym: 202612,
          amount: 50,
          status: 'pagado',
          concept: 'Cena',
          repays_payment_id: 'a',
        },
      },
    });
  });

  it('R6: en un mes posterior (con el del gasto cerrado), I −50 y J +50 que suman 0', () => {
    const closed = { ...dic, closed: true };
    const result = planRepay(
      input({ months: [closed, ene], date: '2027-01-05', categoryId: 'comer' }),
    );
    expect(result).toEqual({
      ok: true,
      plan: {
        kind: 'later',
        month_id: 'm01',
        category_id: 'comer',
        date: '2027-01-05',
        group: 'Cena · Carlos te lo pagó',
        income: { amount: -50, concept: 'Carlos (devuelve su parte)' },
        offset: { amount: 50, concept: 'Ya contado en diciembre 2026' },
        repayment: {
          debt_id: 'carlos',
          ym: 202701,
          amount: 50,
          status: 'pagado',
          concept: 'Cena',
          repays_payment_id: 'a',
        },
      },
    });
    if (result.ok && result.plan.kind === 'later') {
      expect(result.plan.income.amount + result.plan.offset.amount).toBe(0);
    }
  });

  it('R10: en otro mes hace falta una categoría que exista en él', () => {
    const wrong = { months: [dic, ene], date: '2027-01-05' };
    expect(planRepay(input({ ...wrong, categoryId: null }))).toEqual({
      ok: false,
      error: 'Elige una categoría.',
    });
    expect(planRepay(input({ ...wrong, categoryId: 'viaje' }))).toEqual({
      ok: false,
      error: 'Elige una categoría.',
    });
  });

  it('R12: una parte ya pagada no se paga dos veces', () => {
    const r = { ...a, id: 'r', amount: 50, repays_payment_id: 'a' };
    expect(planRepay(input({ payments: [a, r] }))).toEqual({
      ok: false,
      error: 'Carlos ya te pagó su parte.',
    });
  });

  it('solo con la compensación de un gasto', () => {
    expect(planRepay(input({ cover: { ...k, covers_movement_id: null } })).ok).toBe(false);
    expect(planRepay(input({ cover: undefined })).ok).toBe(false);
  });

  it('el nombre del grupo no repite ni pasa de 60', () => {
    expect(repayGroupName('Cena', carlos, ['cena · carlos te lo pagó'])).toBe(
      'Cena · Carlos te lo pagó (2)',
    );
    expect(repayGroupName('x'.repeat(80), carlos)).toHaveLength(60);
  });

  it('categoría por defecto: la del gasto, salvo si es solo de su mes', () => {
    expect(repayDefaultCategory({ category_id: 'comer' }, categories)).toBe('comer');
    expect(repayDefaultCategory({ category_id: 'viaje' }, categories)).toBe('');
  });
});

describe('repayPreview', () => {
  const cover = { amount: -50, date: '2026-12-05', concept: 'Carlos (su parte)' };
  it('mismo mes', () => {
    expect(repayPreview({ kind: 'same', month: dic }, cover, carlos, 202612, '2026-12-21')).toBe(
      '«Carlos (su parte)» pasará a cobrado el 21/12. Carlos dejará de deberte 50,00 €.',
    );
  });
  it('mes posterior', () => {
    expect(repayPreview({ kind: 'later', month: ene }, cover, carlos, 202612, '2027-01-05')).toBe(
      'En enero 2027 se apuntarán un ingreso de 50,00 € y un ajuste interno de +50,00 €, que ' +
        'suman 0: diciembre 2026 no cambia. Carlos dejará de deberte 50,00 €.',
    );
  });
});

describe('bloqueos mientras está pagada (R4, R8, R11)', () => {
  const r = { ...a, id: 'r', amount: 50, repays_payment_id: 'a' };
  const aAna = { ...a, id: 'a2', debt_id: 'ana', amount: -20 };
  const kAna = { amount: -20, debt_payment_id: 'a2' };
  const covers = [{ amount: -50, debt_payment_id: 'a' }, kAna];
  const payments = [a, aAna, r];
  const debts = [carlos, ana];

  it('no se quita ni cambia la parte de Carlos; la de Ana sí', () => {
    const lock = 'Carlos ya te pagó su parte: deshaz antes «Me lo ha pagado».';
    expect(coversLockError(covers, payments, debts, null)).toBe(lock);
    expect(coversLockError(covers, payments, debts, [])).toBe(lock);
    expect(coversLockError(covers, payments, debts, [{ debt_id: 'carlos', amount: 30 }])).toBe(
      lock,
    );
    expect(coversLockError(covers, payments, debts, [{ debt_id: 'carlos', amount: 50 }])).toBe(
      null,
    );
    expect(
      coversLockError(covers, payments, debts, [
        { debt_id: 'carlos', amount: 50 },
        { debt_id: 'ana', amount: 10 },
      ]),
    ).toBe(null);
  });

  it('isRepaid', () => {
    expect(isRepaid(payments, 'a')).toBe(true);
    expect(isRepaid(payments, 'a2')).toBe(false);
  });

  it('I y J: no cambian importe, categoría, estado ni mes; sí el concepto', () => {
    const i = {
      amount: -50,
      category_id: 'comer',
      status: 'cobrado' as const,
      month_id: 'm01',
      debt_payment_id: 'r',
      offsets_movement_id: null,
    };
    expect(repayPieceOf(i, payments)).toBe('income');
    expect(repayPieceOf({ debt_payment_id: null, offsets_movement_id: 'i' }, payments)).toBe(
      'offset',
    );
    expect(repayPieceOf({ debt_payment_id: 'a', offsets_movement_id: null }, payments)).toBe(null);
    expect(repayPieceEditError(i, i)).toBe(null);
    expect(repayPieceEditError(i, { ...i, amount: -40 })).toMatch(/usa «Deshacer»/);
    expect(repayPieceEditError(i, { ...i, category_id: 'otra' })).not.toBe(null);
    expect(repayPieceEditError(i, { ...i, status: 'previsto' })).not.toBe(null);
  });
});

describe('planUndoRepay', () => {
  const r = { ...a, id: 'r', amount: 50, repays_payment_id: 'a' };

  it('R3: en el mismo mes, desde A o desde R', () => {
    const cobrada = { ...k, status: 'cobrado' as const };
    const plan = { kind: 'same', repaymentId: 'r', coverId: 'k', expenseId: 'g' };
    expect(planUndoRepay('a', [a, r], [cobrada], [dic])).toEqual({ ok: true, plan });
    expect(planUndoRepay('r', [a, r], [cobrada], [dic])).toEqual({ ok: true, plan });
  });

  it('R7: en un mes posterior se borran I (y J con él) y R; no con su mes cerrado', () => {
    const r1 = { ...r, ym: 202701 };
    const i = {
      id: 'i',
      month_id: 'm01',
      debt_payment_id: 'r',
      covers_movement_id: null,
      status: 'cobrado' as const,
    };
    expect(planUndoRepay('a', [a, r1], [k, i], [dic, ene])).toEqual({
      ok: true,
      plan: { kind: 'later', repaymentId: 'r', incomeId: 'i' },
    });
    expect(planUndoRepay('a', [a, r1], [k, i], [dic, { ...ene, closed: true }])).toEqual({
      ok: false,
      error: 'enero 2027 está cerrado.',
    });
  });

  it('sin pagar no hay nada que deshacer', () => {
    expect(planUndoRepay('a', [a], [k], [dic]).ok).toBe(false);
  });
});

describe('paymentMovementId: el pago que enseña "Ver en el mes"', () => {
  const r = { ...a, id: 'r', amount: 50, repays_payment_id: 'a' };
  it('A enseña K; R, el ingreso I o K si se pagó en el mismo mes', () => {
    expect(paymentMovementId(a, [k])).toBe('k');
    expect(paymentMovementId(r, [k])).toBe('k');
    expect(paymentMovementId(r, [k, { id: 'i', debt_payment_id: 'r' }])).toBe('i');
    expect(paymentMovementId(a, [])).toBe(null);
  });
});

describe('repaidWhen y unrepaidParts', () => {
  const r = { ...a, id: 'r', amount: 50, repays_payment_id: 'a' };
  it('fecha de K cobrada, fecha de I o el mes de R', () => {
    expect(repaidWhen('a', [a], [k])).toBe(null);
    expect(repaidWhen('a', [a, r], [{ ...k, status: 'cobrado', date: '2026-12-21' }])).toBe(
      '21/12',
    );
    const i = { debt_payment_id: 'r', covers_movement_id: null, status: 'cobrado' as const };
    expect(repaidWhen('a', [a, { ...r, ym: 202701 }], [k, { ...i, date: '2027-01-05' }])).toBe(
      '05/01',
    );
    expect(repaidWhen('a', [a, { ...r, ym: 202701 }], [k])).toBe('enero 2027');
  });

  it('partes sin devolver de una deuda', () => {
    const manual = { ...a, id: 'm', amount: -30 };
    expect(unrepaidParts('carlos', [a, manual], ['a']).map((p) => p.id)).toEqual(['a']);
    expect(unrepaidParts('carlos', [a, r, manual], ['a'])).toEqual([]);
  });
});
