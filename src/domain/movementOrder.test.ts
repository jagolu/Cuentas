import { describe, expect, it } from 'vitest';
import { groupMovements } from './movementMarks';
import type { RecurringById } from './movementMarks';
import {
  byMovementOrder,
  moveMovementItem,
  movementItemIds,
  movementItemKey,
  nextMovementSort,
} from './movementOrder';
import type { Movement } from './types';

const mov = (id: string, extra: Partial<Movement> = {}): Movement => ({
  id,
  month_id: 'm',
  category_id: 'gato',
  date: '2026-12-01',
  amount: 10,
  concept: id,
  status: 'previsto',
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

describe('byMovementOrder', () => {
  it('ordena por sort; a igual sort, por fecha y después por created_at', () => {
    const list = [
      mov('nuevo', { sort: 1, date: '2026-12-01' }),
      mov('pienso', { date: '2026-12-15' }),
      mov('arena', { date: '2026-12-01', created_at: '2026-12-01T00:00:02Z' }),
      mov('vacuna', { date: '2026-12-01', created_at: '2026-12-01T00:00:01Z' }),
    ];
    expect(list.sort(byMovementOrder).map((m) => m.id)).toEqual([
      'vacuna',
      'arena',
      'pienso',
      'nuevo',
    ]);
  });
});

describe('nextMovementSort', () => {
  const list = [
    mov('a', { sort: 0 }),
    mov('b', { sort: 4 }),
    mov('otra', { category_id: 'casa', sort: 9 }),
    mov('otro mes', { month_id: 'm2', sort: 7 }),
  ];

  it('uno más que el mayor de esa categoría en ese mes', () => {
    expect(nextMovementSort(list, 'm', 'gato')).toBe(5);
    expect(nextMovementSort(list, 'm', 'casa')).toBe(10);
  });

  it('0 si la categoría está vacía', () => {
    expect(nextMovementSort(list, 'm', 'luz')).toBe(0);
  });
});

describe('moveMovementItem', () => {
  const items = ['a', 'b', 'c', 'd'];

  it('sube y baja un puesto', () => {
    expect(moveMovementItem(items, 2, -1)).toEqual(['a', 'c', 'b', 'd']);
    expect(moveMovementItem(items, 0, 1)).toEqual(['b', 'a', 'c', 'd']);
  });

  it('fuera de los límites no cambia nada y no toca la lista original', () => {
    expect(moveMovementItem(items, 0, -1)).toEqual(items);
    expect(moveMovementItem(items, 3, 1)).toEqual(items);
    expect(items).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('movementItemIds', () => {
  const recurring: RecurringById = new Map([
    ['r1', { installments: 12, jar_group: 'Gato' }],
    ['r2', { installments: 6, jar_group: 'gato' }],
  ]);
  const list = [
    mov('hucha1', { recurring_id: 'r1' }),
    mov('pienso'),
    mov('hucha2', { recurring_id: 'r2' }),
    mov('arena'),
  ];

  it('la superhucha se mueve entera y sus huchas quedan seguidas', () => {
    const items = groupMovements(list, recurring);
    expect(items.map(movementItemKey)).toEqual(['jar:gato', 'pienso', 'arena']);
    const moved = moveMovementItem(items, 0, 1);
    expect(movementItemIds(moved)).toEqual(['pienso', 'hucha1', 'hucha2', 'arena']);
  });
});
