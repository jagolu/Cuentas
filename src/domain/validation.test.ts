import { describe, expect, it } from 'vitest';
import type { Movement } from './types';
import type { RecurringById } from './movementMarks';
import {
  jarValidationKey,
  validationCountText,
  validationItemLabel,
  validationList,
} from './validation';
import type { ValidationItem } from './validation';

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
  offsets_movement_id: null,
  created_at: '2026-12-01T00:00:00Z',
  cleared_at: null,
  ...extra,
});

const categories = [
  { id: 'compras', name: 'Compras' },
  { id: 'casa', name: 'Casa' },
  { id: 'gato', name: 'Gato' },
];

const noJars: RecurringById = new Map();

/** Id del movimiento suelto o alias de la superhucha, con su importe. */
const row = (i: ValidationItem): [string, number] =>
  i.kind === 'movement' ? [i.movement.id, i.movement.amount] : [i.name, i.total];

describe('validationList', () => {
  it('ordena por fecha, el más antiguo primero, sin mirar el orden del Mes', () => {
    const list = validationList(
      [
        mov('luz', '2026-12-15', 40, { category_id: 'casa', sort: 0 }),
        mov('súper', '2026-12-03', 62.35, { sort: 2 }),
        mov('nómina', '2026-12-01', -1800, { category_id: 'casa', sort: 1 }),
      ],
      categories,
      noJars,
    );
    expect(list.map((i) => [...row(i), i.categoryName])).toEqual([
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
      noJars,
    );
    expect(list.map(row)).toEqual([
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
      noJars,
    );
    expect(list.map((i) => row(i)[0])).toEqual(['a', 'b']);
  });

  it('quita los validados en esta ronda y no junta los grupos de pagos (azul)', () => {
    const list = validationList(
      [
        mov('pedido1', '2026-12-02', 12.5, { pay_group: 'Amazon' }),
        mov('pedido2', '2026-12-04', 7.99, { pay_group: 'Amazon' }),
        mov('pedido3', '2026-12-06', 30, { pay_group: 'Amazon' }),
      ],
      categories,
      noJars,
      new Set(['pedido2']),
    );
    expect(list.map(row)).toEqual([
      ['pedido1', 12.5],
      ['pedido3', 30],
    ]);
  });

  it('categoría desconocida: nombre vacío', () => {
    expect(
      validationList([mov('x', '2026-12-01', 5, { category_id: 'otra' })], categories, noJars),
    ).toEqual([
      {
        kind: 'movement',
        key: 'x',
        movement: expect.objectContaining({ id: 'x' }),
        categoryName: '',
      },
    ]);
  });

  it('todo validado: lista vacía', () => {
    expect(validationList([mov('x', '2026-12-01', 5)], categories, noJars, new Set(['x']))).toEqual(
      [],
    );
  });

  it('cada ronda empieza de cero: sin validados salen los 3 pagos, aunque antes se validaran', () => {
    const movements = [
      mov('súper', '2026-12-03', 62.35),
      mov('luz', '2026-12-15', 40),
      mov('nómina', '2026-12-01', -1800),
    ];
    const ronda1 = validationList(movements, categories, noJars, new Set(['nómina', 'súper']));
    expect(ronda1.map(row)).toEqual([['luz', 40]]);
    const ronda2 = validationList(movements, categories, noJars);
    expect(ronda2.map(row)).toEqual([
      ['nómina', -1800],
      ['súper', 62.35],
      ['luz', 40],
    ]);
  });
});

describe('superhuchas en «Validar»: un único pago', () => {
  // Gaticos: Quasi 4,50 + Termi 4,50 + pipeta trimestral 6 + pienso 36 = 51 €, una transferencia.
  const recurring: RecurringById = new Map([
    ['quasi', { installments: 12, jar_group: 'Gaticos' }],
    ['termi', { installments: 12, jar_group: ' Gaticos ' }],
    ['pipetaT', { installments: 3, jar_group: 'gaticos' }],
    ['pienso', { installments: 2, jar_group: 'Gaticos' }],
    ['vacaciones', { installments: 10, jar_group: null }],
    ['netflix', { installments: null, jar_group: 'Gaticos' }],
  ]);
  const hucha = (id: string, amount: number, extra: Partial<Movement> = {}) =>
    mov(id, '2026-12-04', amount, { category_id: 'gato', recurring_id: id, ...extra });
  const gaticos = [
    hucha('quasi', 4.5, { created_at: '2026-12-01T00:00:01Z' }),
    hucha('termi', 4.5, { created_at: '2026-12-01T00:00:02Z' }),
    hucha('pipetaT', 6, { created_at: '2026-12-01T00:00:03Z' }),
    hucha('pienso', 36, { created_at: '2026-12-01T00:00:04Z' }),
  ];

  it('las 4 huchas de Gaticos salen en una sola línea de 51 € con el alias', () => {
    const list = validationList(
      [
        mov('pipeta', '2026-12-03', 19.5, { category_id: 'gato' }),
        ...gaticos,
        mov('súper', '2026-12-05', 62.35),
      ],
      categories,
      recurring,
    );
    expect(list.map((i) => [i.kind, ...row(i), i.categoryName])).toEqual([
      ['movement', 'pipeta', 19.5, 'Gato'],
      ['jar', 'Gaticos', 51, 'Gato'],
      ['movement', 'súper', 62.35, 'Compras'],
    ]);
    const jar = list[1];
    expect(jar?.kind === 'jar' && jar.movements.map((m) => m.id)).toEqual([
      'quasi',
      'termi',
      'pipetaT',
      'pienso',
    ]);
    expect(jar?.kind === 'jar' && [jar.key, jar.status, jar.date]).toEqual([
      'jar:gaticos',
      'cobrado',
      '2026-12-04',
    ]);
    expect(validationCountText(list.length)).toBe('Quedan 3 por validar');
  });

  it('prevista: la superhucha entera va al final; las huchas sueltas y sin cuotas van solas', () => {
    const list = validationList(
      [
        ...gaticos.map((m) => ({ ...m, status: 'previsto' as const, date: '2026-12-01' })),
        // Mismo día: la hucha suelta se dio de alta antes (00:00:00) que las de Gaticos.
        mov('vacaciones', '2026-12-01', 50, { status: 'previsto', recurring_id: 'vacaciones' }),
        mov('netflix', '2026-12-08', 13.99, { recurring_id: 'netflix' }),
      ],
      categories,
      recurring,
    );
    expect(list.map((i) => [i.kind, ...row(i)])).toEqual([
      ['movement', 'netflix', 13.99],
      ['movement', 'vacaciones', 50],
      ['jar', 'Gaticos', 51],
    ]);
    expect(list[2]?.kind === 'jar' && list[2].status).toBe('previsto');
  });

  it('huchas de categorías distintas: un solo pago con las dos categorías', () => {
    const list = validationList(
      [hucha('quasi', 4.5), hucha('pienso', 36, { category_id: 'casa', date: '2026-12-06' })],
      categories,
      recurring,
    );
    expect(list.map((i) => [...row(i), i.categoryName])).toEqual([['Gaticos', 40.5, 'Gato, Casa']]);
    expect(list[0]?.kind === 'jar' && list[0].date).toBe('2026-12-06');
  });

  it('se valida entera con su clave y el aviso lleva el alias y la suma', () => {
    const list = validationList(gaticos, categories, recurring);
    const [jar] = list;
    expect(jar && validationItemLabel(jar)).toEqual({ concept: 'Gaticos', amount: 51 });
    expect(
      validationList(gaticos, categories, recurring, new Set([jarValidationKey('GATICOS')])),
    ).toEqual([]);
  });
});

describe('validationCountText', () => {
  it('singular, plural y nada pendiente', () => {
    expect(validationCountText(0)).toBe('Todo validado');
    expect(validationCountText(1)).toBe('Queda 1 por validar');
    expect(validationCountText(12)).toBe('Quedan 12 por validar');
  });
});
