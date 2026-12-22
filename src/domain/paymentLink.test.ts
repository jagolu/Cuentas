// Enlazar un pago ya hecho (spec 07 §11). ym = 202612.
import { describe, expect, it } from 'vitest';
import type { Debt, DebtPayment } from './atrasos';
import {
  SIGN_ERROR,
  canLinkPayment,
  hasLinkOptions,
  linkMovementFields,
  linkOptions,
  linkPreview,
  linkValue,
  parseLinkForm,
  parseLinkValue,
  releasedPaymentId,
  sameLink,
  savedLinkOf,
} from './paymentLink';
import type { Recurring } from './types';

const YM = 202612;

const debt = (id: string, direction: Debt['direction'], extra: Partial<Debt> = {}): Debt => ({
  id,
  name: id === 'cesar' ? 'César' : 'Carlos',
  direction,
  total: 250,
  category_id: null,
  recurring_id: null,
  note: '',
  closed: false,
  sort: 0,
  ...extra,
});

const pay = (
  id: string,
  debt_id: string,
  ym: number,
  amount: number,
  status: DebtPayment['status'] = 'pendiente',
): DebtPayment => ({ id, debt_id, ym, amount, status, concept: '' });

const jar = (id: string, extra: Partial<Recurring> = {}): Recurring => ({
  id,
  category_id: 'c',
  concept: id === 'viaje' ? 'Viaje' : id,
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

const cesar = debt('cesar', 'debo');
const carlos = debt('carlos', 'me_deben');
const debts = [cesar, carlos];
// César debo 250 con pendientes de 50 en 202611 (atrasado) y 202612; Carlos con uno de 40.
const payments = [
  pay('c11', 'cesar', 202611, 50),
  pay('c12', 'cesar', 202612, 50),
  pay('k1', 'carlos', 202612, 40),
  pay('kp', 'carlos', 202602, 40, 'pagado'),
];
const recurring = [
  jar('viaje'),
  jar('netflix', { installments: null }),
  jar('furbo', { deferred: true }),
  jar('vieja', { active: false }),
];
const jarMap = new Map(recurring.map((r) => [r.id, r]));

const plain = {
  status: 'cobrado' as const,
  recurring_id: null,
  debt_payment_id: null,
  covers_movement_id: null,
  extra_jar_id: null,
  offsets_movement_id: null,
};

describe('valor del desplegable', () => {
  it('ida y vuelta', () => {
    expect(linkValue({ kind: 'abono', paymentId: 'c11' })).toBe('abono:c11');
    expect(parseLinkValue('abono:c11')).toEqual({ kind: 'abono', paymentId: 'c11' });
    expect(parseLinkValue('hucha:viaje')).toEqual({ kind: 'hucha', jarId: 'viaje' });
    expect(parseLinkValue('')).toBeNull();
    expect(parseLinkValue('abono:')).toBeNull();
    expect(parseLinkValue('otro:x')).toBeNull();
  });

  it('sameLink', () => {
    expect(sameLink(null, null)).toBe(true);
    expect(sameLink({ kind: 'hucha', jarId: 'a' }, null)).toBe(false);
    expect(sameLink({ kind: 'hucha', jarId: 'a' }, { kind: 'hucha', jarId: 'a' })).toBe(true);
    expect(sameLink({ kind: 'abono', paymentId: 'a' }, { kind: 'hucha', jarId: 'a' })).toBe(false);
  });
});

describe('enlace guardado y cuándo sale el bloque (H10)', () => {
  it('aportación extra y abono de un cobrado', () => {
    expect(savedLinkOf({ ...plain, extra_jar_id: 'viaje' }, jarMap)).toEqual({
      kind: 'hucha',
      jarId: 'viaje',
    });
    expect(savedLinkOf({ ...plain, debt_payment_id: 'c11' }, jarMap)).toEqual({
      kind: 'abono',
      paymentId: 'c11',
    });
    expect(savedLinkOf(plain, jarMap)).toBeNull();
  });

  it('un previsto "(abono)", una cuota de hucha o una compensación no son de este bloque', () => {
    const previsto = { ...plain, status: 'previsto' as const, debt_payment_id: 'c12' };
    const cuota = { ...plain, recurring_id: 'viaje', debt_payment_id: 'c12' };
    const k = {
      ...plain,
      status: 'interno' as const,
      debt_payment_id: 'a',
      covers_movement_id: 'g',
    };
    for (const m of [previsto, cuota, k]) {
      expect(savedLinkOf(m, jarMap)).toBeNull();
      expect(canLinkPayment(m, jarMap, false)).toBe(false);
    }
  });

  it('nuevo o suelto sí; con "Lo pagué por otra persona" no', () => {
    expect(canLinkPayment(undefined, jarMap, false)).toBe(true);
    expect(canLinkPayment(plain, jarMap, false)).toBe(true);
    expect(canLinkPayment({ ...plain, debt_payment_id: 'c11' }, jarMap, false)).toBe(true);
    // Un recurrente sin cuotas (Netflix) no es una hucha.
    expect(canLinkPayment({ ...plain, recurring_id: 'netflix' }, jarMap, false)).toBe(true);
    expect(canLinkPayment(plain, jarMap, true)).toBe(false);
    expect(canLinkPayment(undefined, jarMap, true)).toBe(false);
  });
});

describe('opciones de "Qué paga" (§11.1)', () => {
  it('gasto: abonos de lo que debo sin movimiento y huchas activas no aplazadas', () => {
    const o = linkOptions('gasto', debts, payments, [], recurring, YM);
    expect(o.debts).toHaveLength(1);
    expect(o.debts[0]?.debt.id).toBe('cesar');
    expect(o.debts[0]?.options).toEqual([
      { value: 'abono:c11', label: 'noviembre 2026 · 50,00 € · atrasado' },
      { value: 'abono:c12', label: 'diciembre 2026 · 50,00 €' },
    ]);
    expect(o.jars).toEqual([{ value: 'hucha:viaje', label: 'Viaje' }]);
    expect(hasLinkOptions(o)).toBe(true);
  });

  it('H4: ingreso: solo lo que me deben, sin huchas', () => {
    const o = linkOptions('ingreso', debts, payments, [], recurring, YM);
    expect(o.debts.map((g) => g.debt.id)).toEqual(['carlos']);
    expect(o.debts[0]?.options.map((x) => x.value)).toEqual(['abono:k1']);
    expect(o.jars).toEqual([]);
  });

  it('H5: el abono con previsto no sale; las deudas cerradas tampoco', () => {
    const o = linkOptions('gasto', debts, payments, ['c12'], recurring, YM);
    expect(o.debts[0]?.options.map((x) => x.value)).toEqual(['abono:c11']);
    const closed = linkOptions('gasto', [{ ...cesar, closed: true }], payments, [], [], YM);
    expect(hasLinkOptions(closed)).toBe(false);
  });

  it('el enlace guardado sale aunque ya esté pagado o la hucha esté inactiva', () => {
    const paid = [pay('c11', 'cesar', 202611, 50, 'pagado'), pay('c12', 'cesar', 202612, 50)];
    const o = linkOptions('gasto', debts, paid, ['c11'], recurring, YM, {
      kind: 'abono',
      paymentId: 'c11',
    });
    expect(o.debts[0]?.options).toEqual([
      { value: 'abono:c11', label: 'noviembre 2026 · 50,00 € · pagado' },
      { value: 'abono:c12', label: 'diciembre 2026 · 50,00 €' },
    ]);
    const j = linkOptions('gasto', [], [], [], recurring, YM, { kind: 'hucha', jarId: 'vieja' });
    expect(j.jars.map((x) => x.label)).toEqual(['Viaje', 'vieja (inactiva)']);
  });
});

describe('validación del bloque (§11.3)', () => {
  const parse = (
    value: string,
    kind: 'gasto' | 'ingreso' = 'gasto',
    status: 'cobrado' | 'previsto' | 'interno' = 'cobrado',
    saved: Parameters<typeof parseLinkForm>[3] = null,
  ) => parseLinkForm({ on: true, value }, kind, status, saved, debts, payments);

  it('sin marcar no enlaza nada', () => {
    expect(
      parseLinkForm({ on: false, value: 'abono:c11' }, 'gasto', 'previsto', null, debts, payments),
    ).toEqual({
      ok: true,
      value: null,
    });
  });

  it('H1 y H7: abono o hucha', () => {
    expect(parse('abono:c11')).toEqual({ ok: true, value: { kind: 'abono', paymentId: 'c11' } });
    expect(parse('hucha:viaje', 'gasto', 'interno')).toEqual({
      ok: true,
      value: { kind: 'hucha', jarId: 'viaje' },
    });
    expect(parse('abono:k1', 'ingreso')).toEqual({
      ok: true,
      value: { kind: 'abono', paymentId: 'k1' },
    });
  });

  it('errores: sin elegir, signo y previsto (H8)', () => {
    expect(parse('')).toEqual({ ok: false, error: 'Elige qué paga.' });
    expect(parse('abono:nada')).toEqual({ ok: false, error: 'Elige qué paga.' });
    expect(parse('abono:c11', 'ingreso')).toEqual({ ok: false, error: SIGN_ERROR });
    expect(parse('abono:k1', 'gasto')).toEqual({ ok: false, error: SIGN_ERROR });
    expect(parse('hucha:viaje', 'ingreso')).toEqual({ ok: false, error: SIGN_ERROR });
    expect(parse('abono:c11', 'gasto', 'previsto')).toEqual({
      ok: false,
      error: 'Solo se puede enlazar un pago cobrado o interno.',
    });
    // Si el enlace ya estaba, se puede guardar aunque pase a previsto (como hasta ahora).
    expect(parse('abono:c11', 'gasto', 'previsto', { kind: 'abono', paymentId: 'c11' }).ok).toBe(
      true,
    );
  });
});

describe('qué va a pasar (§11.2)', () => {
  const abono = { kind: 'abono' as const, paymentId: 'c11' };
  it('H1–H3: pagado, faltan o sobran', () => {
    expect(linkPreview(abono, 50, debts, payments)).toBe('El abono pasará a pagado (50,00 €).');
    expect(linkPreview(abono, 30, debts, payments)).toBe(
      'Faltan 20,00 €: después podrás replanificarlos.',
    );
    expect(linkPreview(abono, 70, debts, payments)).toBe(
      'Sobran 20,00 €: se descuentan de los abonos siguientes.',
    );
  });

  it('H4: un ingreso de −40 paga los 40 de Carlos', () => {
    expect(linkPreview({ kind: 'abono', paymentId: 'k1' }, -40, debts, payments)).toBe(
      'El abono pasará a pagado (40,00 €).',
    );
  });

  it('sin nada que decir: ya pagado, sin importe o signo contrario', () => {
    expect(linkPreview(null, 50, debts, payments)).toBeNull();
    expect(linkPreview({ kind: 'abono', paymentId: 'kp' }, -40, debts, payments)).toBeNull();
    expect(linkPreview(abono, Number.NaN, debts, payments)).toBeNull();
    expect(linkPreview(abono, -50, debts, payments)).toBeNull();
    expect(linkPreview({ kind: 'hucha', jarId: 'viaje' }, 30, debts, payments)).toBe(
      'Aportación extra: la cuota de la hucha no cambia.',
    );
  });
});

describe('campos al guardar', () => {
  const a = { kind: 'abono' as const, paymentId: 'c11' };
  const b = { kind: 'abono' as const, paymentId: 'c12' };
  const h = { kind: 'hucha' as const, jarId: 'viaje' };

  it('se pone lo nuevo, se quita lo que se suelta y lo demás no se indica', () => {
    expect(linkMovementFields(a, null)).toEqual({ debt_payment_id: 'c11' });
    expect(linkMovementFields(h, null)).toEqual({ extra_jar_id: 'viaje' });
    expect(linkMovementFields(null, a)).toEqual({ debt_payment_id: null });
    expect(linkMovementFields(null, h)).toEqual({ extra_jar_id: null });
    expect(linkMovementFields(h, a)).toEqual({ debt_payment_id: null, extra_jar_id: 'viaje' });
    expect(linkMovementFields(null, null)).toEqual({});
  });

  it('abono que vuelve a pendiente', () => {
    expect(releasedPaymentId(null, a)).toBe('c11');
    expect(releasedPaymentId(b, a)).toBe('c11');
    expect(releasedPaymentId(a, a)).toBeNull();
    expect(releasedPaymentId(a, null)).toBeNull();
    expect(releasedPaymentId(null, h)).toBeNull();
  });
});
