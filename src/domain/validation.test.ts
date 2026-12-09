import { describe, expect, it } from 'vitest';
import type { Movement } from './types';
import { validationCountText, validationList } from './validation';

const mov = (
  id: string,
  date: string,
  amount: number,
  extra: Partial<Movement> = {},
): Movement => ({
  id,
  month_id: 'm',
  category_id: 'compras',
  date,
  amount,
  concept: id,
  status: 'cobrado',
  recurring_id: null,
  debt_payment_id: null,
  sort: 0,
  pay_group: null,
  covers_movement_id: null,
  extra_jar_id: null,
  created_at: '2026-12-01T00:00:00Z',
  ...extra,
});

const categories = [
  { id: 'compras', name: 'Compras' },
  { id: 'casa', name: 'Casa' },
];

describe('validationList', () => {
  it('ordena por fecha, el más antiguo primero, sin mirar el orden del Mes', () => {
    const list = validationList(
      [
        mov('luz', '2026-12-15', 40, { category_id: 'casa', sort: 0 }),
        mov('súper', '2026-12-03', 62.35, { sort: 2 }),
        mov('nómina', '2026-12-01', -1800, { category_id: 'casa', sort: 1 }),
      ],
      categories,
    );
    expect(list.map((i) => [i.movement.id, i.movement.amount, i.categoryName])).toEqual([
      ['nómina', -1800, 'Casa'],
      ['súper', 62.35, 'Compras'],
      ['luz', 40, 'Casa'],
    ]);
  });

  it('los previstos van al final, también por fecha entre ellos', () => {
    const list = validationList(
      [
        mov('lisboa', '2026-12-02', 150, { status: 'previsto' }),
        mov('súper', '2026-12-20', 62.35),
        mov('electricista', '2026-12-01', 300, { status: 'previsto' }),
        mov('ajuste', '2026-12-10', 5, { status: 'interno' }),
        mov('nómina', '2026-12-05', -1800, { category_id: 'casa' }),
      ],
      categories,
    );
    expect(list.map((i) => [i.movement.id, i.movement.amount])).toEqual([
      ['nómina', -1800],
      ['ajuste', 5],
      ['súper', 62.35],
      ['electricista', 300],
      ['lisboa', 150],
    ]);
  });

  it('el mismo día, por orden de alta', () => {
    const list = validationList(
      [
        mov('b', '2026-12-05', 10, { created_at: '2026-12-05T10:00:00Z' }),
        mov('a', '2026-12-05', 20, { created_at: '2026-12-05T09:00:00Z' }),
      ],
      categories,
    );
    expect(list.map((i) => i.movement.id)).toEqual(['a', 'b']);
  });

  it('quita los validados en esta ronda y no agrupa (grupos de pagos ni superhuchas)', () => {
    const list = validationList(
      [
        mov('pedido1', '2026-12-02', 12.5, { pay_group: 'Amazon' }),
        mov('pedido2', '2026-12-04', 7.99, { pay_group: 'Amazon' }),
        mov('pedido3', '2026-12-06', 30, { pay_group: 'Amazon' }),
      ],
      categories,
      new Set(['pedido2']),
    );
    expect(list.map((i) => [i.movement.id, i.movement.amount])).toEqual([
      ['pedido1', 12.5],
      ['pedido3', 30],
    ]);
  });

  it('categoría desconocida: nombre vacío', () => {
    expect(
      validationList([mov('x', '2026-12-01', 5, { category_id: 'otra' })], categories),
    ).toEqual([{ movement: expect.objectContaining({ id: 'x' }), categoryName: '' }]);
  });

  it('todo validado: lista vacía', () => {
    expect(validationList([mov('x', '2026-12-01', 5)], categories, new Set(['x']))).toEqual([]);
  });

  it('cada ronda empieza de cero: sin validados salen los 3 pagos, aunque antes se validaran', () => {
    const movements = [
      mov('súper', '2026-12-03', 62.35),
      mov('luz', '2026-12-15', 40),
      mov('nómina', '2026-12-01', -1800),
    ];
    const ronda1 = validationList(movements, categories, new Set(['nómina', 'súper']));
    expect(ronda1.map((i) => [i.movement.id, i.movement.amount])).toEqual([['luz', 40]]);
    const ronda2 = validationList(movements, categories);
    expect(ronda2.map((i) => [i.movement.id, i.movement.amount])).toEqual([
      ['nómina', -1800],
      ['súper', 62.35],
      ['luz', 40],
    ]);
  });
});

describe('validationCountText', () => {
  it('singular, plural y nada pendiente', () => {
    expect(validationCountText(0)).toBe('Todo validado');
    expect(validationCountText(1)).toBe('Queda 1 por validar');
    expect(validationCountText(12)).toBe('Quedan 12 por validar');
  });
});
