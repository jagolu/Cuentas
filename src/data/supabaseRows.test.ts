import { describe, expect, it } from 'vitest';
import type { MonthPlan } from '../domain';
import {
  num,
  openMonthArgs,
  toBudget,
  toCategory,
  toMonth,
  toMovement,
  toRecurring,
  toSettings,
  replanArgs,
  toDebt,
  toDebtPayment,
  coversArgs,
  jarLinkArgs,
  repayArgs,
} from './supabaseRows';

describe('num', () => {
  it('convierte numeric de Postgres (string o number) a number con 2 decimales', () => {
    expect(num('1234.56')).toBe(1234.56);
    expect(num('-8.10')).toBe(-8.1);
    expect(num(19.5)).toBe(19.5);
    expect(num('0.105')).toBe(0.11);
  });

  it('null, undefined o basura cuentan como 0', () => {
    expect(num(null)).toBe(0);
    expect(num(undefined)).toBe(0);
    expect(num('abc')).toBe(0);
  });
});

describe('openMonthArgs (parámetros de la RPC open_month)', () => {
  const plan: MonthPlan = {
    month: {
      ym: 202612,
      base_income: 2393,
      savings: 500,
      carry_over: 16.89,
      closed: false,
      first_movement_id: null,
    },
    budgets: [{ category_id: 'gato', original: 104.24, prevision: 110 }],
    movements: [
      {
        category_id: 'gato',
        date: '2026-12-01',
        amount: 36,
        concept: 'Hucha pienso (1/2)',
        status: 'previsto',
        recurring_id: 'r10',
        debt_payment_id: null,
      },
    ],
  };

  it('envía el mes sin `closed`, y presupuestos y movimientos tal cual', () => {
    expect(openMonthArgs(plan)).toEqual({
      p_month: { ym: 202612, base_income: 2393, savings: 500, carry_over: 16.89 },
      p_budgets: plan.budgets,
      p_movements: plan.movements,
    });
  });

  it('aplica las correcciones de la vista previa, redondeadas', () => {
    expect(openMonthArgs(plan, { savings: 300, carry_over: 134.384 }).p_month).toEqual({
      ym: 202612,
      base_income: 2393,
      savings: 300,
      carry_over: 134.38,
    });
  });
});

describe('filas de Supabase → tipos del dominio', () => {
  it('settings', () => {
    expect(
      toSettings({
        user_id: 'u',
        base_income: '2393.00',
        savings_default: '500.00',
        bank_checkpoint_id: null,
        updated_at: '2026-12-03T10:00:00Z',
      }),
    ).toEqual({ base_income: 2393, savings_default: 500, bank_checkpoint_id: null });
  });

  it('categoría: quita user_id y created_at y normaliza budget', () => {
    expect(
      toCategory({
        id: 'c1',
        user_id: 'u',
        name: 'Jueguitos',
        grp: 'opcional',
        budget: '100.00',
        pool: 'Javi',
        external: false,
        sort: 9,
        active: true,
        created_at: 'x',
      }),
    ).toEqual({
      id: 'c1',
      name: 'Jueguitos',
      grp: 'opcional',
      budget: 100,
      pool: 'Javi',
      external: false,
      sort: 9,
      active: true,
      // Antes de la migración 0005 la columna no existe: cuenta como categoría de siempre.
      month_id: null,
    });
    expect(toCategory({ id: 'v', name: 'Viaje', month_id: 'dic' }).month_id).toBe('dic');
  });

  it('recurrente con y sin cuotas', () => {
    const base = {
      id: 'r1',
      user_id: 'u',
      category_id: 'c1',
      concept: 'Hucha pienso',
      amount: '36.00',
      active: true,
      sort: 11,
      created_at: 'x',
    };
    expect(toRecurring({ ...base, installments: 2, start_ym: 202612 })).toMatchObject({
      amount: 36,
      installments: 2,
      start_ym: 202612,
    });
    expect(toRecurring({ ...base, installments: null, start_ym: null })).toMatchObject({
      installments: null,
      start_ym: null,
    });
  });

  it('recurrente: estado al nacer y superhucha (antes de la migración 0004 no vienen)', () => {
    const base = { id: 'r1', category_id: 'c1', concept: 'Vacuna', amount: 4.5 };
    expect(toRecurring(base)).toMatchObject({
      initial_status: 'previsto',
      jar_group: null,
      // Antes de la migración 0006 no viene.
      deferred: false,
    });
    expect(toRecurring({ ...base, deferred: true }).deferred).toBe(true);
    // Saldo inicial (0013): numeric como string; antes de la migración no viene → 0.
    expect(toRecurring(base).initial_balance).toBe(0);
    expect(toRecurring({ ...base, initial_balance: '45.00' }).initial_balance).toBe(45);
    expect(
      toRecurring({ ...base, initial_status: 'interno', jar_group: 'Mascotas' }),
    ).toMatchObject({ initial_status: 'interno', jar_group: 'Mascotas' });
  });

  it('mes', () => {
    expect(
      toMonth({
        id: 'm1',
        user_id: 'u',
        ym: 202612,
        base_income: '2393',
        savings: '300.00',
        carry_over: '-57.68',
        closed: false,
        created_at: 'x',
      }),
    ).toEqual({
      id: 'm1',
      ym: 202612,
      base_income: 2393,
      savings: 300,
      carry_over: -57.68,
      closed: false,
      first_movement_id: null,
      snapshot: null,
    });
    expect(toMonth({ id: 'm1', ym: 202612, first_movement_id: 'x1' }).first_movement_id).toBe('x1');
  });

  it('presupuesto del mes', () => {
    expect(
      toBudget({
        month_id: 'm1',
        category_id: 'c1',
        user_id: 'u',
        original: '30.00',
        prevision: '50.00',
      }),
    ).toEqual({ month_id: 'm1', category_id: 'c1', original: 30, prevision: 50 });
  });

  it('movimiento: importe negativo y fecha tal cual', () => {
    expect(
      toMovement({
        id: 'x1',
        user_id: 'u',
        month_id: 'm1',
        category_id: 'c1',
        date: '2026-12-10',
        amount: '-44.99',
        concept: 'devolución',
        status: 'cobrado',
        recurring_id: null,
        created_at: '2026-12-10T09:00:00.123456+00:00',
      }),
    ).toEqual({
      id: 'x1',
      month_id: 'm1',
      category_id: 'c1',
      date: '2026-12-10',
      amount: -44.99,
      concept: 'devolución',
      status: 'cobrado',
      recurring_id: null,
      // Antes de la migración 0006 la columna no existe.
      debt_payment_id: null,
      // Ni la de la 0008: 0 conserva el orden por fecha.
      sort: 0,
      // Ni la de la 0009: pago suelto.
      pay_group: null,
      // Ni la de la 0010: no es una compensación.
      covers_movement_id: null,
      // Ni la de la 0014: sin aportación extra.
      extra_jar_id: null,
      // Ni la de la 0019: no es el ajuste de una devolución.
      offsets_movement_id: null,
      created_at: '2026-12-10T09:00:00.123456+00:00',
      // Ni la de la 0017: el cobrado, desde que se creó.
      cleared_at: '2026-12-10T09:00:00.123456+00:00',
    });
    expect(toMovement({ id: 'x2', debt_payment_id: 'p1' }).debt_payment_id).toBe('p1');
    expect(toMovement({ id: 'x3', sort: 3 }).sort).toBe(3);
    expect(toMovement({ id: 'x4', pay_group: 'Amazon' }).pay_group).toBe('Amazon');
    expect(toMovement({ id: 'x5', covers_movement_id: 'g' }).covers_movement_id).toBe('g');
    expect(toMovement({ id: 'x7', extra_jar_id: 'j' }).extra_jar_id).toBe('j');
    expect(toMovement({ id: 'x9', offsets_movement_id: 'i' }).offsets_movement_id).toBe('i');
    // Con la 0017: el momento de cobro tal cual, y null si no está cobrado.
    const cobradoEl10 = toMovement({
      id: 'x8',
      status: 'cobrado',
      created_at: '2026-12-01T08:00:00+00:00',
      cleared_at: '2026-12-10T12:00:00+00:00',
    });
    expect(cobradoEl10.cleared_at).toBe('2026-12-10T12:00:00+00:00');
    expect(toMovement({ id: 'x9', status: 'previsto', cleared_at: null }).cleared_at).toBeNull();
    expect(toMovement({ id: 'x10', status: 'previsto', created_at: 'x' }).cleared_at).toBeNull();
  });

  it('deuda: total numeric, nota y categoría vacías', () => {
    expect(
      toDebt({
        id: 'd1',
        user_id: 'u',
        name: 'César',
        direction: 'debo',
        total: '250.00',
        category_id: null,
        note: null,
        closed: false,
        sort: 2,
        created_at: 'x',
      }),
    ).toEqual({
      id: 'd1',
      name: 'César',
      direction: 'debo',
      total: 250,
      category_id: null,
      recurring_id: null,
      note: '',
      closed: false,
      sort: 2,
    });
    expect(toDebt({ id: 'd1', direction: 'debo', recurring_id: 'jar' }).recurring_id).toBe('jar');
  });

  it('abono: importe negativo', () => {
    expect(
      toDebtPayment({
        id: 'p1',
        user_id: 'u',
        debt_id: 'd1',
        ym: 202607,
        amount: '-30.00',
        status: 'pagado',
        concept: 'Regalo carlos cumple',
        created_at: 'x',
      }),
    ).toEqual({
      id: 'p1',
      debt_id: 'd1',
      ym: 202607,
      amount: -30,
      status: 'pagado',
      concept: 'Regalo carlos cumple',
    });
    // Con la 0019, solo las devoluciones llevan repays_payment_id.
    expect(toDebtPayment({ id: 'r', repays_payment_id: 'a' }).repays_payment_id).toBe('a');
    expect('repays_payment_id' in toDebtPayment({ id: 'p', repays_payment_id: null })).toBe(false);
  });
});

describe('repayArgs (parámetros de la RPC repay_cover)', () => {
  const repayment = {
    debt_id: 'carlos',
    ym: 202612,
    amount: 50,
    status: 'pagado' as const,
    concept: 'Cena',
    repays_payment_id: 'a',
  };
  it('mismo mes: solo la fecha', () => {
    expect(repayArgs('a', { kind: 'same', coverId: 'k', date: '2026-12-21', repayment })).toEqual({
      p_payment: 'a',
      p_date: '2026-12-21',
      p_month: null,
      p_category: null,
      p_income_concept: null,
      p_offset_concept: null,
      p_group: null,
    });
  });
  it('mes posterior: mes, categoría, textos y grupo', () => {
    expect(
      repayArgs('a', {
        kind: 'later',
        month_id: 'm01',
        category_id: 'comer',
        date: '2027-01-05',
        group: 'Cena · Carlos te lo pagó',
        income: { amount: -50, concept: 'Carlos (devuelve su parte)' },
        offset: { amount: 50, concept: 'Ya contado en diciembre 2026' },
        repayment: { ...repayment, ym: 202701 },
      }),
    ).toEqual({
      p_payment: 'a',
      p_date: '2027-01-05',
      p_month: 'm01',
      p_category: 'comer',
      p_income_concept: 'Carlos (devuelve su parte)',
      p_offset_concept: 'Ya contado en diciembre 2026',
      p_group: 'Cena · Carlos te lo pagó',
    });
  });
});

describe('replanArgs (parámetros de la RPC apply_debt_replan)', () => {
  it('envía los cambios del dominio tal cual', () => {
    const result = {
      updated: [
        { id: 'p1', debt_id: 'd', ym: 202612, amount: 0, status: 'pagado' as const, concept: '' },
      ],
      created: [
        { debt_id: 'd', ym: 202703, amount: 20, status: 'pendiente' as const, concept: '' },
      ],
      deletedIds: ['p9'],
    };
    expect(replanArgs(result)).toEqual({
      p_updated: result.updated,
      p_created: result.created,
      p_deleted: ['p9'],
    });
  });
});

describe('coversArgs (parámetros de la RPC set_movement_covers)', () => {
  const mov = (id: string, extra: Partial<ReturnType<typeof toMovement>> = {}) => ({
    ...toMovement({ id, month_id: 'm', category_id: 'c', amount: 60, concept: 'Cena' }),
    ...extra,
  });
  const carlos = { id: 'd1', name: 'Carlos' };
  const ana = { id: 'd2', name: 'Ana' };

  it('al crear: textos de cada compensación y abono, y un grupo libre', () => {
    const g = mov('g');
    const taken = mov('o', { pay_group: 'Cena · Carlos' });
    expect(coversArgs(g, [g, taken], [{ debt_id: 'd1', amount: 30.004, debt: carlos }])).toEqual({
      p_movement: 'g',
      p_covers: [{ debt: 'd1', amount: 30, concept: 'Carlos (su parte)', payment_concept: 'Cena' }],
      p_group: 'Cena · Carlos (2)',
    });
  });

  it('F14: con dos personas, una entrada por persona y el grupo con los dos nombres', () => {
    const g = mov('g', { amount: 90 });
    const args = coversArgs(
      g,
      [g],
      [
        { debt_id: 'd1', amount: 30, debt: carlos },
        { debt_id: 'd2', amount: 20, debt: ana },
      ],
    );
    expect(args.p_covers).toEqual([
      { debt: 'd1', amount: 30, concept: 'Carlos (su parte)', payment_concept: 'Cena' },
      { debt: 'd2', amount: 20, concept: 'Ana (su parte)', payment_concept: 'Cena' },
    ]);
    expect(args.p_group).toBe('Cena · Carlos y Ana');
  });

  it('si el gasto ya tiene grupo, se usa ese', () => {
    const g = mov('g', { pay_group: 'Sábado' });
    expect(coversArgs(g, [g], [{ debt_id: 'd1', amount: 30, debt: carlos }]).p_group).toBe(
      'Sábado',
    );
  });

  it('al quitar: el gasto sale del grupo si se queda solo', () => {
    const g = mov('g', { pay_group: 'Cena · Carlos y Ana' });
    const k1 = mov('k1', { pay_group: 'Cena · Carlos y Ana', covers_movement_id: 'g' });
    const k2 = mov('k2', { pay_group: 'Cena · Carlos y Ana', covers_movement_id: 'g' });
    expect(coversArgs(g, [g, k1, k2], [])).toEqual({
      p_movement: 'g',
      p_covers: [],
      p_group: null,
    });
    const otro = mov('o', { pay_group: 'Cena · Carlos y Ana' });
    expect(coversArgs(g, [g, k1, k2, otro], []).p_group).toBe('Cena · Carlos y Ana');
  });
});

describe('jarLinkArgs (parámetros de la RPC link_debt_jar)', () => {
  it('pasa los abonos que se borran, los nuevos con su id (sin debt_id) y los enlaces', () => {
    expect(
      jarLinkArgs(
        { id: 'cesar' },
        { id: 'jar' },
        {
          deletedPaymentIds: ['old'],
          deletedMovementIds: ['abono'],
          created: [
            { id: 'n1', debt_id: 'cesar', ym: 202701, amount: 25, status: 'pagado', concept: '' },
          ],
          links: [{ movement_id: 'q1', payment_id: 'n1' }],
          unplanned: 0,
        },
      ),
    ).toEqual({
      p_debt: 'cesar',
      p_recurring: 'jar',
      p_deleted: ['old'],
      p_created: [{ id: 'n1', ym: 202701, amount: 25, status: 'pagado', concept: '' }],
      p_links: [{ movement_id: 'q1', payment_id: 'n1' }],
    });
  });
});
