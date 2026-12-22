import { describe, expect, it } from 'vitest';
import { computeSummary } from './budget';
import { groupMonthMovements, groupMovements, payGroupOf } from './movementMarks';
import type { RecurringById } from './movementMarks';
import { movementItemIds, movementItemKey } from './movementOrder';
import {
  PAY_GROUP_MAX,
  payGroupCandidates,
  payGroupChanges,
  payGroupNameError,
  payGroupNames,
  payGroupSelectionError,
  payGroupTotal,
  proposePayGroupName,
} from './payGroups';
import type { Movement } from './types';

const mov = (id: string, amount: number, extra: Partial<Movement> = {}): Movement => ({
  id,
  month_id: 'm',
  category_id: 'compras',
  date: '2026-12-01',
  amount,
  concept: id,
  status: 'cobrado',
  recurring_id: null,
  debt_payment_id: null,
  sort: 0,
  pay_group: null,
  covers_movement_id: null,
  extra_jar_id: null,
  offsets_movement_id: null,
  created_at: '2026-12-01T00:00:00Z',
  cleared_at: null,
  ...extra,
});

const recurring: RecurringById = new Map([
  ['quasi', { installments: 12, jar_group: 'Mascotas' }],
  ['pienso', { installments: 2, jar_group: 'Mascotas' }],
]);

describe('groupMonthMovements: grupos de pagos (azul)', () => {
  it('junta los del mismo grupo en una línea con la suma, en el sitio del primero', () => {
    const list = [
      mov('luz', 40),
      mov('pedido1', 12.5, { pay_group: 'Amazon' }),
      mov('agua', 20),
      mov('pedido2', 7.25, { pay_group: ' amazon ' }),
    ];
    const items = groupMonthMovements(list, recurring);
    expect(items.map(movementItemKey)).toEqual(['luz', 'group:amazon', 'agua']);
    expect(items[1]).toMatchObject({ kind: 'group', name: 'Amazon', total: 19.75 });
    // Al guardar un orden, los pagos del grupo quedan seguidos.
    expect(movementItemIds(items)).toEqual(['luz', 'pedido1', 'pedido2', 'agua']);
  });

  it('el estado del grupo es previsto si queda alguno por cobrar', () => {
    const items = groupMonthMovements(
      [
        mov('a', 10, { pay_group: 'G', status: 'cobrado' }),
        mov('b', 5, { pay_group: 'G', status: 'previsto' }),
      ],
      recurring,
    );
    expect(items[0]).toMatchObject({ kind: 'group', status: 'previsto', total: 15 });
  });

  it('suma ingresos y gastos: 30 − 8,40 = 21,60', () => {
    const items = groupMonthMovements(
      [mov('compra', 30, { pay_group: 'Zara' }), mov('devolución', -8.4, { pay_group: 'Zara' })],
      recurring,
    );
    expect(items[0]).toMatchObject({ kind: 'group', total: 21.6 });
  });

  it('un grupo con un solo pago se ve suelto', () => {
    const items = groupMonthMovements([mov('solo', 10, { pay_group: 'G' })], recurring);
    expect(items).toEqual([
      { kind: 'movement', movement: expect.objectContaining({ id: 'solo' }) },
    ]);
  });

  it('la superhucha manda sobre el grupo de pagos', () => {
    const items = groupMonthMovements(
      [
        mov('quasi', 4.5, { recurring_id: 'quasi', pay_group: 'G' }),
        mov('pienso', 20, { recurring_id: 'pienso' }),
        mov('x', 1, { pay_group: 'G' }),
        mov('y', 2, { pay_group: 'G' }),
      ],
      recurring,
    );
    expect(items.map(movementItemKey)).toEqual(['jar:mascotas', 'group:g']);
    expect(items[0]).toMatchObject({ total: 24.5 });
    expect(items[1]).toMatchObject({ total: 3 });
  });

  it('un grupo y una superhucha con el mismo nombre no se mezclan', () => {
    const items = groupMonthMovements(
      [
        mov('quasi', 4.5, { recurring_id: 'quasi' }),
        mov('x', 1, { pay_group: 'Mascotas' }),
        mov('y', 2, { pay_group: 'Mascotas' }),
      ],
      recurring,
    );
    expect(items.map(movementItemKey)).toEqual(['jar:mascotas', 'group:mascotas']);
  });

  it('Banco (groupMovements) no junta los grupos de pagos', () => {
    const items = groupMovements(
      [mov('a', 1, { pay_group: 'G' }), mov('b', 2, { pay_group: 'G' })],
      recurring,
    );
    expect(items.map((i) => i.kind)).toEqual(['movement', 'movement']);
  });

  it('agrupar no cambia los cálculos del mes', () => {
    const cats = [{ id: 'compras', grp: 'opcional' as const }];
    const budgets = { compras: { original: 100, prevision: 100 } };
    const totals = { base_income: 2000, savings: 500, carry_over: 0 };
    const loose = [mov('a', 12.5), mov('b', 7.25, { status: 'previsto' })];
    const grouped = loose.map((m) => ({ ...m, pay_group: 'Amazon' }));
    const before = computeSummary(totals, cats, budgets, loose);
    const after = computeSummary(totals, cats, budgets, grouped);
    expect(after).toEqual(before);
    expect(after.rows[0]).toMatchObject({ spent: 19.75, pending: 7.25, remaining: 80.25 });
  });

  it('payGroupOf recorta y trata el blanco como suelto', () => {
    expect(payGroupOf({ pay_group: '  Amazon ' })).toBe('Amazon');
    expect(payGroupOf({ pay_group: '   ' })).toBeNull();
    expect(payGroupOf({ pay_group: null })).toBeNull();
  });
});

describe('payGroupCandidates', () => {
  const list = [
    mov('quasi', 4.5, { recurring_id: 'quasi' }),
    mov('luz', 40),
    mov('p1', 12.5, { pay_group: 'Amazon' }),
    mov('p2', 7.25, { pay_group: 'Amazon' }),
    mov('suelto', 3, { pay_group: 'Viejo' }),
    mov('agua', 20),
  ];

  it('al agrupar: los sueltos, sin huchas de superhucha ni pagos de otro grupo', () => {
    expect(payGroupCandidates(list, recurring).map((m) => m.id)).toEqual(['luz', 'suelto', 'agua']);
  });

  it('al editar: también los del propio grupo, en su sitio', () => {
    expect(payGroupCandidates(list, recurring, 'amazon').map((m) => m.id)).toEqual([
      'luz',
      'p1',
      'p2',
      'suelto',
      'agua',
    ]);
  });
});

describe('nombre, selección y cambios', () => {
  it('propone los conceptos unidos con « + », sin repetir', () => {
    expect(proposePayGroupName(['Pedido 1', ' Pedido 2 '])).toBe('Pedido 1 + Pedido 2');
    expect(proposePayGroupName(['Amazon', 'amazon', ''])).toBe('Amazon');
    expect(proposePayGroupName([])).toBe('');
    expect(proposePayGroupName(['a'.repeat(50), 'b'.repeat(50)])).toHaveLength(PAY_GROUP_MAX);
  });

  it('el nombre es obligatorio y como mucho de 60 caracteres', () => {
    expect(payGroupNameError('  ')).toBe('Ponle un nombre al grupo.');
    expect(payGroupNameError('Amazon')).toBeNull();
    expect(payGroupNameError('x'.repeat(61))).toBe('Máximo 60 caracteres.');
  });

  it('no deja repetir el nombre de otro grupo de la categoría', () => {
    const list = [
      mov('p1', 1, { pay_group: 'Amazon' }),
      mov('p2', 2, { pay_group: 'Amazon' }),
      mov('z1', 3, { pay_group: 'Zara' }),
      mov('z2', 4, { pay_group: 'Zara' }),
      mov('resto', 5, { pay_group: 'Viejo' }),
    ];
    // Un grupo de un solo pago no cuenta: se ve suelto.
    expect(payGroupNames(list, recurring)).toEqual(['Amazon', 'Zara']);
    expect(payGroupNames(list, recurring, ' AMAZON')).toEqual(['Zara']);
    expect(payGroupNameError(' zara ', ['Zara'])).toBe(
      'Ya hay otro grupo con ese nombre en esta categoría.',
    );
    expect(payGroupNameError('Viejo', payGroupNames(list, recurring))).toBeNull();
  });

  it('hacen falta al menos dos pagos', () => {
    expect(payGroupSelectionError(1)).toBe('Elige al menos dos pagos.');
    expect(payGroupSelectionError(2)).toBeNull();
  });

  it('total de la selección: 12,50 + 7,25 + 0,1 = 19,85', () => {
    expect(payGroupTotal([{ amount: 12.5 }, { amount: 7.25 }, { amount: 0.1 }])).toBe(19.85);
  });

  it('al guardar: los elegidos entran y los demás con grupo se sueltan', () => {
    const candidates = [
      { id: 'luz', pay_group: null },
      { id: 'p1', pay_group: 'Amazon' },
      { id: 'p2', pay_group: 'Amazon' },
      { id: 'p3', pay_group: 'Amazon' },
      { id: 'resto', pay_group: 'Viejo' },
      { id: 'agua', pay_group: null },
    ];
    // En el orden de la lista, aunque se marquen en otro.
    expect(payGroupChanges(candidates, ['p3', 'luz', 'p1'])).toEqual({
      set: ['luz', 'p1', 'p3'],
      clear: ['p2', 'resto'],
    });
    expect(payGroupChanges(candidates, [])).toEqual({
      set: [],
      clear: ['p1', 'p2', 'p3', 'resto'],
    });
  });
});
