import { describe, expect, it } from 'vitest';
import { computeSummary } from './budget';
import {
  groupMovements,
  isJarMovement,
  jarGroupOf,
  jarGroupStatus,
  jarPayDate,
  jarPayDateError,
  payJarGroup,
  selectableStatuses,
  type RecurringById,
} from './movementMarks';
import type { Movement, MovementStatus } from './types';

const mov = (
  id: string,
  amount: number,
  status: MovementStatus = 'cobrado',
  recurring_id: string | null = null,
): Movement => ({
  id,
  month_id: 'm',
  category_id: 'gato',
  date: '2026-12-01',
  amount,
  concept: id,
  status,
  recurring_id,
  debt_payment_id: null,
  sort: 0,
  pay_group: null,
  covers_movement_id: null,
  extra_jar_id: null,
  offsets_movement_id: null,
  created_at: `2026-12-01T00:00:0${id.length}Z`,
  cleared_at: null,
});

const recurring: RecurringById = new Map([
  ['quasi', { installments: 12, jar_group: 'Mascotas' }],
  ['termi', { installments: 12, jar_group: ' Mascotas ' }],
  ['pienso', { installments: 2, jar_group: 'mascotas' }],
  ['pipetaT', { installments: 3, jar_group: null }],
  ['churus', { installments: null, jar_group: 'Mascotas' }],
]);

describe('huchas (lila) y superhuchas', () => {
  it('es hucha si lo generó un recurrente con cuotas', () => {
    expect(isJarMovement(mov('a', 4.5, 'previsto', 'quasi'), recurring)).toBe(true);
    expect(isJarMovement(mov('b', 6, 'previsto', 'pipetaT'), recurring)).toBe(true);
    expect(isJarMovement(mov('c', 33.74, 'previsto', 'churus'), recurring)).toBe(false);
    expect(isJarMovement(mov('d', 10), recurring)).toBe(false);
    expect(isJarMovement(mov('e', 10, 'previsto', 'borrado'), recurring)).toBe(false);
  });

  it('la superhucha solo cuenta para huchas y se recorta', () => {
    expect(jarGroupOf(mov('a', 1, 'previsto', 'termi'), recurring)).toBe('Mascotas');
    expect(jarGroupOf(mov('b', 1, 'previsto', 'pipetaT'), recurring)).toBeNull();
    // Un recurrente sin cuotas no es hucha aunque tenga alias guardado.
    expect(jarGroupOf(mov('c', 1, 'previsto', 'churus'), recurring)).toBeNull();
  });

  it('estado de la superhucha: previsto si queda alguna, interno si todas lo son, si no cobrado', () => {
    expect(jarGroupStatus([{ status: 'interno' }, { status: 'previsto' }])).toBe('previsto');
    expect(jarGroupStatus([{ status: 'interno' }, { status: 'interno' }])).toBe('interno');
    expect(jarGroupStatus([{ status: 'interno' }, { status: 'cobrado' }])).toBe('cobrado');
  });

  it('agrupa las huchas de la misma superhucha en el sitio de la primera', () => {
    const items = groupMovements(
      [
        mov('churus', 33.74, 'previsto', 'churus'),
        mov('quasi', 4.5, 'interno', 'quasi'),
        mov('pipetaT', 6, 'previsto', 'pipetaT'),
        mov('termi', 4.5, 'interno', 'termi'),
        mov('pienso', 36, 'previsto', 'pienso'),
        mov('cafe', 2.4),
      ],
      recurring,
    );
    expect(
      items.map((i) =>
        i.kind === 'movement'
          ? i.movement.id
          : [i.name, i.movements.map((m) => m.id), i.total, i.status],
      ),
    ).toEqual([
      'churus',
      // 4,50 + 4,50 + 36 = 45 €; queda el pienso por cobrar → previsto.
      ['Mascotas', ['quasi', 'termi', 'pienso'], 45, 'previsto'],
      'pipetaT',
      'cafe',
    ]);
  });
});

describe('estado interno (punto azul)', () => {
  it('cuenta como gastado, igual que cobrado, pero no como pendiente de cobrar', () => {
    const summary = computeSummary(
      { base_income: 2393, savings: 500, carry_over: 0 },
      [{ id: 'gato', grp: 'fijo', budget: 110 }],
      { gato: { original: 110, prevision: 110 } },
      [
        mov('pipeta', 19.5, 'previsto'),
        mov('vacuna', 4.5, 'interno'),
        // Ajuste: el gasto de 10 € no cuenta este mes, con su ingreso ficticio de −10 €.
        mov('ajuste', -10, 'interno'),
        mov('churus', 33.74, 'cobrado'),
      ],
    );
    const gato = summary.rows[0]!;
    expect(gato.spent).toBe(47.74); // 19,50 + 4,50 − 10 + 33,74
    expect(gato.pending).toBe(19.5);
    expect(gato.remaining).toBe(62.26); // 110 − 47,74
    expect(summary.pendingTotal).toBe(19.5);
  });
});

describe('pagar una superhucha desde la raíz', () => {
  // Gaticos en diciembre: 4,50 + 4,50 + 6 + 36 = 51 €, un único pago.
  const gaticos = [
    mov('quasi', 4.5, 'previsto', 'quasi'),
    mov('termi', 4.5, 'previsto', 'termi'),
    mov('pipeta', 6, 'previsto', 'pipetaT'),
    mov('pienso', 36, 'previsto', 'pienso'),
  ];

  it('pasa todas las previstas a cobrado con la misma fecha y sin tocar importes', () => {
    const paid = payJarGroup(gaticos, 'cobrado', '2026-12-05');
    expect(paid.map((m) => [m.id, m.status, m.date, m.amount])).toEqual([
      ['quasi', 'cobrado', '2026-12-05', 4.5],
      ['termi', 'cobrado', '2026-12-05', 4.5],
      ['pipeta', 'cobrado', '2026-12-05', 6],
      ['pienso', 'cobrado', '2026-12-05', 36],
    ]);
    expect(jarGroupStatus(paid)).toBe('cobrado');
    // El gasto de la categoría no cambia: solo deja de estar pendiente.
    const before = computeSummary(
      { base_income: 100, savings: 0, carry_over: 0 },
      [{ id: 'gato', grp: 'fijo' }],
      {},
      gaticos,
    );
    const after = computeSummary(
      { base_income: 100, savings: 0, carry_over: 0 },
      [{ id: 'gato', grp: 'fijo' }],
      {},
      paid,
    );
    expect([before.rows[0]!.spent, before.pendingTotal]).toEqual([51, 51]);
    expect([after.rows[0]!.spent, after.pendingTotal]).toEqual([51, 0]);
  });

  it('Cuotas internas: solo cambia las previstas; las ya pagadas se quedan como estaban', () => {
    const cuotas = [
      mov('amazon', 4.16, 'previsto', 'quasi'),
      mov('furbo', 3.2, 'cobrado', 'termi'),
      mov('crunchy', 5, 'previsto', 'pienso'),
    ];
    const paid = payJarGroup(cuotas, 'interno', '2026-12-01');
    expect(paid.map((m) => [m.id, m.status])).toEqual([
      ['amazon', 'interno'],
      ['crunchy', 'interno'],
    ]);
  });

  it('fecha propuesta: hoy si es del mes; si no, la de la primera prevista', () => {
    expect(jarPayDate(gaticos, 202612, new Date(2026, 11, 4))).toBe('2026-12-04');
    expect(jarPayDate(gaticos, 202611, new Date(2026, 11, 4))).toBe('2026-12-01');
    expect(jarPayDate([], 202611, new Date(2026, 11, 4))).toBe('2026-11-01');
  });

  it('la fecha tiene que ser del mes', () => {
    expect(jarPayDateError('2026-12-31', 202612)).toBeNull();
    expect(jarPayDateError('2027-01-01', 202612)).toBe('La fecha debe ser de diciembre 2026.');
    expect(jarPayDateError('', 202612)).toBe('La fecha debe ser de diciembre 2026.');
  });
});

describe('estado de una hucha de una superhucha: solo se paga desde la raíz', () => {
  it('prevista: no se puede cambiar de estado desde su formulario', () => {
    expect(selectableStatuses(mov('q', 4.5, 'previsto', 'quasi'), recurring)).toEqual(['previsto']);
  });

  it('ya pagada (cobrada o interna): solo puede volver a prevista', () => {
    expect(selectableStatuses(mov('q', 4.5, 'cobrado', 'quasi'), recurring)).toEqual([
      'cobrado',
      'previsto',
    ]);
    expect(selectableStatuses(mov('t', 4.5, 'interno', 'termi'), recurring)).toEqual([
      'previsto',
      'interno',
    ]);
  });

  it('hucha suelta, recurrente sin cuotas, pago normal o nuevo: los tres estados', () => {
    const all = ['cobrado', 'previsto', 'interno'];
    expect(selectableStatuses(mov('p', 6, 'previsto', 'pipetaT'), recurring)).toEqual(all);
    expect(selectableStatuses(mov('c', 33.74, 'previsto', 'churus'), recurring)).toEqual(all);
    expect(selectableStatuses(mov('x', 10, 'previsto'), recurring)).toEqual(all);
    expect(selectableStatuses(undefined, recurring)).toEqual(all);
  });
});
