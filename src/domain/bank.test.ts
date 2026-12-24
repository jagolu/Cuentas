import { describe, expect, it } from 'vitest';
import {
  backfillClearedAt,
  chargeFormFor,
  clearedAt,
  clearedKey,
  groupPendingByMonth,
  parseChargeForm,
  parsePlannedAmount,
} from './bank';
import type { Month, Movement } from './types';

const month = (id: string, ym: number, closed = false): Month => ({
  id,
  ym,
  base_income: 2393,
  savings: 500,
  carry_over: 0,
  closed,
  first_movement_id: null,
});

const mov = (
  id: string,
  month_id: string,
  amount: number,
  extra: Partial<Movement> = {},
): Movement => ({
  id,
  month_id,
  category_id: 'c1',
  date: '2026-12-01',
  amount,
  concept: id,
  status: 'previsto',
  recurring_id: null,
  debt_payment_id: null,
  sort: 0,
  pay_group: null,
  covers_movement_id: null,
  extra_jar_id: null,
  offsets_movement_id: null,
  created_at: '2026-12-01T10:00:00.000Z',
  cleared_at: null,
  ...extra,
});

describe('groupPendingByMonth', () => {
  const nov = month('nov', 202611, true);
  const dic = month('dic', 202612);

  it('agrupa por mes en el orden recibido, con el total de cada grupo y el global', () => {
    const pending = [
      mov('seguro', 'nov', 85.4),
      mov('lisboa', 'dic', 150),
      mov('electricista', 'dic', 300),
      mov('devolucion', 'dic', -0.1),
      mov('luz', 'dic', 0.15),
    ];
    const { groups, count, total } = groupPendingByMonth(pending, [dic, nov]);
    expect(groups.map((g) => g.month.ym)).toEqual([202611, 202612]);
    expect(groups[0]!.movements.map((m) => m.id)).toEqual(['seguro']);
    expect(groups[0]!.total).toBe(85.4);
    expect(groups[0]!.month.closed).toBe(true);
    expect(groups[1]!.movements).toHaveLength(4);
    expect(groups[1]!.total).toBe(450.05);
    expect(count).toBe(5);
    expect(total).toBe(535.45);
  });

  it('descarta previstos de meses que ya no existen', () => {
    const { groups, count, total } = groupPendingByMonth([mov('x', 'borrado', 10)], [dic]);
    expect(groups).toEqual([]);
    expect(count).toBe(0);
    expect(total).toBe(0);
  });
});

describe('chargeFormFor', () => {
  it('un previsto de enero cobrado el 24 de diciembre: hoy, y se puede guardar', () => {
    const today = new Date(2026, 11, 24);
    const v = chargeFormFor(mov('luz', 'ene', 60, { date: '2027-01-01' }), 202701, today);
    expect(v.date).toBe('2026-12-24');
    expect(parseChargeForm(v, 202701, '2027-01-01', today)).toEqual({
      ok: true,
      value: { amount: 60, date: '2026-12-24' },
    });
  });

  const lisboa = mov('lisboa', 'dic', 150, { date: '2026-12-05' });

  it('propone el importe previsto y hoy si hoy cae en el mes', () => {
    expect(chargeFormFor(lisboa, 202612, new Date(2026, 11, 20))).toEqual({
      amount: '150,00',
      date: '2026-12-20',
    });
  });

  it('fuera del mes propone la fecha del previsto', () => {
    expect(chargeFormFor(lisboa, 202612, new Date(2027, 0, 3)).date).toBe('2026-12-05');
  });

  it('un ingreso previsto conserva el signo', () => {
    expect(chargeFormFor(mov('dev', 'dic', -8), 202612, new Date(2026, 11, 1)).amount).toBe(
      '-8,00',
    );
  });
});

describe('parseChargeForm', () => {
  it('lee importes con coma y miles y redondea a 2 decimales', () => {
    expect(parseChargeForm({ amount: '1.234,567', date: '2026-12-31' }, 202612)).toEqual({
      ok: true,
      value: { amount: 1234.57, date: '2026-12-31' },
    });
    expect(parseChargeForm({ amount: '-8', date: '2026-12-01' }, 202612)).toEqual({
      ok: true,
      value: { amount: -8, date: '2026-12-01' },
    });
  });

  it('rechaza importe vacío, cero y fechas fuera del mes', () => {
    expect(parseChargeForm({ amount: '', date: '2026-12-01' }, 202612)).toEqual({
      ok: false,
      errors: { amount: 'Escribe un importe.' },
    });
    expect(parseChargeForm({ amount: '0,001', date: '2027-01-01' }, 202612)).toEqual({
      ok: false,
      errors: {
        amount: 'El importe no puede ser 0.',
        date: 'La fecha debe ser de diciembre 2026.',
      },
    });
  });
});

describe('parsePlannedAmount · cambiar el importe de un previsto desde Banco', () => {
  it('Electricista previsto a 300 €: pasa a 275,50 €', () => {
    expect(parsePlannedAmount('275,50', 300)).toEqual({ ok: true, value: 275.5, changed: true });
  });

  it('acepta 1.234,56, redondea y respeta el signo (ingreso previsto)', () => {
    expect(parsePlannedAmount('1.234,567', 1000)).toMatchObject({ ok: true, value: 1234.57 });
    expect(parsePlannedAmount('-8', -10)).toMatchObject({ ok: true, value: -8, changed: true });
  });

  it('mismo importe → válido pero sin cambios', () => {
    expect(parsePlannedAmount('300,00', 300)).toEqual({ ok: true, value: 300, changed: false });
  });

  it('vacío, texto o 0 son errores', () => {
    expect(parsePlannedAmount('', 300)).toEqual({
      ok: false,
      error: 'Escribe un importe.',
      changed: false,
    });
    expect(parsePlannedAmount('abc', 300)).toMatchObject({
      ok: false,
      error: 'Escribe un importe.',
    });
    expect(parsePlannedAmount('0,00', 300)).toMatchObject({
      ok: false,
      error: 'El importe no puede ser 0.',
    });
  });
});

describe('momento de cobro (migración 0017)', () => {
  const now = () => '2026-12-10T12:00:00.000Z';

  it('clearedAt: null si no está cobrado; al pasar a cobrado, ahora; si ya lo estaba, el suyo', () => {
    expect(clearedAt('previsto', undefined, now)).toBeNull();
    expect(clearedAt('interno', { status: 'cobrado', cleared_at: 'x' }, now)).toBeNull();
    expect(clearedAt('cobrado', undefined, now)).toBe('2026-12-10T12:00:00.000Z');
    expect(clearedAt('cobrado', { status: 'previsto', cleared_at: null }, now)).toBe(
      '2026-12-10T12:00:00.000Z',
    );
    expect(
      clearedAt('cobrado', { status: 'cobrado', cleared_at: '2026-12-03T08:00:00.000Z' }, now),
    ).toBe('2026-12-03T08:00:00.000Z');
  });

  it('clearedKey: cleared_at o, sin él, created_at', () => {
    expect(
      clearedKey({ cleared_at: '2026-12-10T12:00:00Z', created_at: '2026-12-01T00:00:00Z' }),
    ).toBe('2026-12-10T12:00:00Z');
    expect(clearedKey({ cleared_at: null, created_at: '2026-12-01T00:00:00Z' })).toBe(
      '2026-12-01T00:00:00Z',
    );
  });

  it('backfillClearedAt: previsto del día 1 cobrado el 10 → día 10; apuntado ya cobrado → su created_at', () => {
    expect(backfillClearedAt('2026-12-01T06:00:00.000Z', '2026-12-10')).toBe(
      '2026-12-10T00:00:00.000Z',
    );
    expect(backfillClearedAt('2026-12-10T18:30:00.000Z', '2026-12-10')).toBe(
      '2026-12-10T18:30:00.000Z',
    );
    // Con fecha anterior (apuntado días después): su created_at.
    expect(backfillClearedAt('2026-12-12T09:00:00.000Z', '2026-12-08')).toBe(
      '2026-12-12T09:00:00.000Z',
    );
  });
});
