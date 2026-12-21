// Pago por otra persona (spec 07 §8): validación, nombres y grupo al quitar el enlace.
import { describe, expect, it } from 'vitest';
import {
  canCover,
  coverAmountError,
  coverConcept,
  coverDebtOptions,
  coverError,
  coverGroupName,
  coverOf,
  coversError,
  coversOf,
  coverShare,
  coverShareError,
  coversTotal,
  groupAfterUncover,
  joinNames,
  NEW_COVER_DEBT,
  newCoverDebt,
  parseCoverForm,
  remainingShare,
  savedCoversOf,
  uncoverText,
} from './cover';

const carlos = { name: ' Carlos ', direction: 'me_deben' as const, closed: false };
const cesar = { name: 'César', direction: 'debo' as const, closed: false };
const jars = new Map([['hucha', { installments: 12, jar_group: null }]]);
const plain = { recurring_id: null, debt_payment_id: null, covers_movement_id: null };

describe('conceptos y opciones', () => {
  it('la compensación se llama "<nombre> (su parte)"', () => {
    expect(coverConcept(carlos)).toBe('Carlos (su parte)');
  });

  it('la parte es el importe de la compensación en positivo', () => {
    expect(coverShare({ amount: -30 })).toBe(30);
    expect(coverOf([{ id: 'k', covers_movement_id: 'g' }], 'g')?.id).toBe('k');
    expect(coverOf([{ id: 'k', covers_movement_id: 'g' }], 'x')).toBeUndefined();
  });

  it('solo se ofrecen las deudas "me deben", abiertas y saldadas por separado', () => {
    const ana = { name: 'Ana', direction: 'me_deben' as const, closed: true };
    expect(coverDebtOptions([carlos, cesar, ana])).toEqual({ open: [carlos], closed: [ana] });
  });

  it('no se pueden enlazar cuotas de hucha, abonos ni compensaciones', () => {
    expect(canCover(plain, jars)).toBe(true);
    expect(canCover({ ...plain, recurring_id: 'hucha' }, jars)).toBe(false);
    expect(canCover({ ...plain, debt_payment_id: 'p' }, jars)).toBe(false);
    expect(canCover({ ...plain, covers_movement_id: 'g' }, jars)).toBe(false);
  });
});

describe('errores (F3 y F5)', () => {
  it('su parte tiene que ser mayor que 0 y no pasar del gasto', () => {
    expect(coverShareError(60, 30)).toBeNull();
    expect(coverShareError(60, 60)).toBeNull();
    expect(coverShareError(60, 0)).toBe('La parte tiene que ser mayor que 0.');
    expect(coverShareError(60, Number.NaN)).toBe('La parte tiene que ser mayor que 0.');
    expect(coverShareError(60, 70)).toBe('No puede ser mayor que el gasto (60,00 €).');
  });

  it('si baja el gasto y la parte no cambia, el mensaje habla de su parte', () => {
    expect(coverShareError(20, 30, 30)).toBe('Su parte (30,00 €) es mayor que el gasto.');
    expect(coverShareError(20, 35, 30)).toBe('No puede ser mayor que el gasto (20,00 €).');
    expect(coverAmountError(20, 30)).toBe('Su parte (30,00 €) es mayor que el gasto.');
    expect(coverAmountError(50, 30)).toBeNull();
    expect(coverAmountError(-60, 30)).toBe(
      'Un ingreso no se puede pagar por otra persona; quita antes el enlace.',
    );
  });

  it('al enlazar se comprueban deuda, tipo de movimiento y parte', () => {
    const g = { ...plain, amount: 60 };
    expect(coverError(g, carlos, 30, jars)).toBeNull();
    expect(coverError(g, undefined, 30, jars)).toBe('Elige quién te lo debe.');
    expect(coverError(g, cesar, 30, jars)).toBe('Solo se puede enlazar a alguien que te debe.');
    expect(coverError({ ...g, recurring_id: 'hucha' }, carlos, 30, jars)).toBe(
      'Este movimiento no se puede pagar por otra persona.',
    );
    expect(coverError({ ...g, amount: -60 }, carlos, 30, jars)).toBe(
      'Solo un gasto se puede pagar por otra persona.',
    );
    expect(coverError(g, carlos, 70, jars)).toBe('No puede ser mayor que el gasto (60,00 €).');
  });
});

describe('grupo de pagos', () => {
  it('"Cena · Carlos", con número si el nombre ya está cogido', () => {
    expect(coverGroupName(' Cena ', carlos)).toBe('Cena · Carlos');
    expect(coverGroupName('Cena', carlos, ['cena · carlos'])).toBe('Cena · Carlos (2)');
    expect(coverGroupName('Cena', carlos, ['Cena · Carlos', 'Cena · Carlos (2)'])).toBe(
      'Cena · Carlos (3)',
    );
  });

  it('se recorta a 60 caracteres, también con el número', () => {
    const long = 'x'.repeat(70);
    expect(coverGroupName(long, carlos)).toHaveLength(60);
    const taken = [coverGroupName(long, carlos)];
    const second = coverGroupName(long, carlos, taken);
    expect(second).toHaveLength(60);
    expect(second.endsWith(' (2)')).toBe(true);
  });

  it('al quitar el enlace, G conserva su grupo solo si tiene otros pagos', () => {
    const g = { id: 'g', month_id: 'm', category_id: 'c', pay_group: 'Cena · Carlos' };
    const k = { ...g, id: 'k' };
    expect(groupAfterUncover([g, k], g, 'k')).toBeNull();
    const otro = { ...g, id: 'o', pay_group: ' cena · carlos ' };
    expect(groupAfterUncover([g, k, otro], g, 'k')).toBe('Cena · Carlos');
    const otraCategoria = { ...otro, category_id: 'c2' };
    expect(groupAfterUncover([g, k, otraCategoria], g, 'k')).toBeNull();
    expect(groupAfterUncover([g], { ...g, pay_group: null }, 'k')).toBeNull();
  });
});

describe('formulario', () => {
  type Person = { debtId: string; newName: string; share: string };
  const person = (p: Partial<Person> = {}): Person => ({
    debtId: 'carlos',
    newName: '',
    share: '30',
    ...p,
  });
  const one = (p: Partial<Person> = {}) => ({ on: true, people: [person(p)] });
  const savedCarlos = [{ debt_id: 'carlos', amount: 30 }];

  it('sin marcar no enlaza a nadie (lista vacía)', () => {
    expect(parseCoverForm({ ...one({ debtId: '' }), on: false }, 60)).toEqual({
      ok: true,
      value: [],
    });
  });

  it('acepta "12,50" y devuelve la deuda y la parte', () => {
    expect(parseCoverForm(one({ share: '12,50' }), 60)).toEqual({
      ok: true,
      value: [{ debt_id: 'carlos', amount: 12.5 }],
    });
  });

  it('pide la deuda y una parte válida', () => {
    expect(parseCoverForm(one({ debtId: '', share: '' }), 60)).toEqual({
      ok: false,
      errors: {
        people: [{ debt: 'Elige quién te lo debe.', share: 'La parte tiene que ser mayor que 0.' }],
      },
    });
    expect(parseCoverForm(one({ share: '70' }), 60)).toEqual({
      ok: false,
      errors: { people: [{ share: 'No puede ser mayor que el gasto (60,00 €).' }] },
    });
    expect(parseCoverForm(one(), 20, savedCarlos)).toEqual({
      ok: false,
      errors: { people: [{ share: 'Su parte (30,00 €) es mayor que el gasto.' }] },
    });
  });

  it('un ingreso enlazado no se guarda', () => {
    expect(parseCoverForm(one(), -60, savedCarlos)).toEqual({
      ok: false,
      errors: {
        people: [
          { share: 'Un ingreso no se puede pagar por otra persona; quita antes el enlace.' },
        ],
      },
    });
  });

  it('"+ Nueva persona…": pide un nombre que no esté ya en la lista', () => {
    const nueva = { debtId: NEW_COVER_DEBT, newName: ' Lucía ' };
    expect(parseCoverForm(one(nueva), 60, [], [carlos])).toEqual({
      ok: true,
      value: [{ new_debt_name: 'Lucía', amount: 30 }],
    });
    expect(parseCoverForm(one({ ...nueva, newName: ' ' }), 60)).toEqual({
      ok: false,
      errors: { people: [{ newName: 'Escribe su nombre.' }] },
    });
    expect(parseCoverForm(one({ ...nueva, newName: 'carlos' }), 60, [], [carlos])).toEqual({
      ok: false,
      errors: { people: [{ newName: 'Ya hay una deuda con ese nombre: elígela en la lista.' }] },
    });
    // César es "debo": no sale en la lista, pero el nombre tampoco se puede repetir.
    expect(parseCoverForm(one({ ...nueva, newName: 'César' }), 60, [], [carlos, cesar])).toEqual({
      ok: false,
      errors: { people: [{ newName: 'Ya hay una deuda con ese nombre.' }] },
    });
  });

  it('la deuda nueva: me debe, total 0, sin categoría y al final', () => {
    expect(newCoverDebt(' Lucía ', [{ sort: 0 }, { sort: 4 }])).toEqual({
      name: 'Lucía',
      direction: 'me_deben',
      total: 0,
      category_id: null,
      note: '',
      closed: false,
      sort: 5,
    });
    expect(newCoverDebt('Lucía', []).sort).toBe(0);
  });

  it('con el importe sin escribir solo se comprueba que la parte sea positiva', () => {
    expect(parseCoverForm(one(), Number.NaN).ok).toBe(true);
    expect(parseCoverForm(one({ share: '0' }), Number.NaN).ok).toBe(false);
  });
});

describe('varias personas (spec 07 §8.6)', () => {
  const two = (a: string, b: string, debtB = 'ana') => ({
    on: true,
    people: [
      { debtId: 'carlos', newName: '', share: a },
      { debtId: debtB, newName: '', share: b },
    ],
  });

  it('F14: cena 90 con Carlos 30 y Ana 20 → una entrada por persona', () => {
    expect(parseCoverForm(two('30', '20'), 90)).toEqual({
      ok: true,
      value: [
        { debt_id: 'carlos', amount: 30 },
        { debt_id: 'ana', amount: 20 },
      ],
    });
  });

  it('F15: entre todos no pueden pasar del gasto, ni repetir persona', () => {
    expect(parseCoverForm(two('60', '40'), 90)).toEqual({
      ok: false,
      errors: { people: [{}, {}], total: 'Entre todos no puede pasar del gasto (90,00 €).' },
    });
    expect(parseCoverForm(two('30', '20', 'carlos'), 90)).toEqual({
      ok: false,
      errors: { people: [{}, { debt: 'Esa persona ya está en la lista.' }] },
    });
  });

  it('dos personas nuevas con el mismo nombre', () => {
    const v = {
      on: true,
      people: [
        { debtId: NEW_COVER_DEBT, newName: 'Lucía', share: '30' },
        { debtId: NEW_COVER_DEBT, newName: ' lucía ', share: '30' },
      ],
    };
    expect(parseCoverForm(v, 90)).toEqual({
      ok: false,
      errors: { people: [{}, { newName: 'Esa persona ya está en la lista.' }] },
    });
  });

  it('F17: si baja el gasto (90 → 45) y las partes no cambian, el mensaje habla de sus partes', () => {
    const saved = [
      { debt_id: 'carlos', amount: 30 },
      { debt_id: 'ana', amount: 20 },
    ];
    expect(parseCoverForm(two('30', '20'), 45, saved)).toEqual({
      ok: false,
      errors: { people: [{}, {}], total: 'Sus partes (50,00 €) suman más que el gasto.' },
    });
    expect(parseCoverForm(two('30', '25'), 45, saved)).toEqual({
      ok: false,
      errors: { people: [{}, {}], total: 'Entre todos no puede pasar del gasto (45,00 €).' },
    });
    expect(coverAmountError(45, 50, 2)).toBe('Sus partes (50,00 €) suman más que el gasto.');
  });

  it('un ingreso con varias personas: el error sale una vez, en la primera', () => {
    expect(parseCoverForm(two('30', '20'), -90)).toEqual({
      ok: false,
      errors: {
        people: [
          { share: 'Un ingreso no se puede pagar por otra persona; quita antes el enlace.' },
          {},
        ],
      },
    });
  });

  it('una fila nueva lleva lo que queda sin repartir', () => {
    const people = two('30', '20').people;
    expect(remainingShare(90, people)).toBe(40);
    expect(remainingShare(90, [...people, { debtId: '', newName: '', share: '' }])).toBe(40);
    expect(remainingShare(50, people)).toBe(0);
    expect(remainingShare(60, two('30', '30').people)).toBe(0);
    expect(remainingShare(Number.NaN, people)).toBe(0);
  });

  it('coversError: cada persona, sin repetir y sin pasar del gasto', () => {
    const g = { ...plain, amount: 90 };
    const c = { ...carlos, id: 'c' };
    const a = { name: 'Ana', direction: 'me_deben' as const, id: 'a' };
    expect(
      coversError(
        g,
        [
          { debt: c, amount: 30 },
          { debt: a, amount: 20 },
        ],
        jars,
      ),
    ).toBeNull();
    expect(coversError(g, [], jars)).toBeNull();
    expect(
      coversError(
        g,
        [
          { debt: c, amount: 30 },
          { debt: c, amount: 20 },
        ],
        jars,
      ),
    ).toBe('Esa persona ya está en la lista.');
    expect(
      coversError(
        g,
        [
          { debt: c, amount: 60 },
          { debt: a, amount: 40 },
        ],
        jars,
      ),
    ).toBe('Entre todos no puede pasar del gasto (90,00 €).');
    expect(
      coversError(
        g,
        [
          { debt: c, amount: 30 },
          { debt: undefined, amount: 20 },
        ],
        jars,
      ),
    ).toBe('Elige quién te lo debe.');
  });

  it('enlaces guardados a partir de las compensaciones y sus abonos', () => {
    const movements = [
      { amount: -30, covers_movement_id: 'g', debt_payment_id: 'p1' },
      { amount: -20, covers_movement_id: 'g', debt_payment_id: 'p2' },
      { amount: -5, covers_movement_id: 'otro', debt_payment_id: 'p3' },
      { amount: -9, covers_movement_id: 'g', debt_payment_id: null },
    ];
    const payments = [
      { id: 'p1', debt_id: 'carlos' },
      { id: 'p2', debt_id: 'ana' },
      { id: 'p3', debt_id: 'ana' },
    ];
    expect(savedCoversOf(movements, payments, 'g')).toEqual([
      { debt_id: 'carlos', amount: 30 },
      { debt_id: 'ana', amount: 20 },
    ]);
    expect(coversOf(movements, 'g')).toHaveLength(3);
    expect(coversTotal(savedCoversOf(movements, payments, 'g'))).toBe(50);
  });

  it('grupo "Cena · Carlos y Ana" y "Cena · Carlos, Ana y Lucía"', () => {
    const ana = { name: 'Ana' };
    const lucia = { name: 'Lucía' };
    expect(joinNames(['Carlos'])).toBe('Carlos');
    expect(coverGroupName('Cena', [carlos, ana])).toBe('Cena · Carlos y Ana');
    expect(coverGroupName('Cena', [carlos, ana, lucia])).toBe('Cena · Carlos, Ana y Lucía');
    expect(coverGroupName('Cena', [carlos, ana], ['Cena · Carlos y Ana'])).toBe(
      'Cena · Carlos y Ana (2)',
    );
  });

  it('al quitar todas las compensaciones, G sale del grupo si se queda solo', () => {
    const g = { id: 'g', month_id: 'm', category_id: 'c', pay_group: 'Cena · Carlos y Ana' };
    expect(
      groupAfterUncover([g, { ...g, id: 'k1' }, { ...g, id: 'k2' }], g, ['k1', 'k2']),
    ).toBeNull();
    expect(groupAfterUncover([g, { ...g, id: 'k1' }, { ...g, id: 'k2' }], g, ['k1'])).toBe(
      'Cena · Carlos y Ana',
    );
  });

  it('avisos: una persona o varias', () => {
    expect(uncoverText([{ name: 'Carlos', amount: 30 }])).toBe(
      'la parte de Carlos (30,00 €) de lo que te debe',
    );
    expect(
      uncoverText([
        { name: 'Carlos', amount: 30 },
        { name: 'Ana', amount: 20 },
      ]),
    ).toBe('de lo que te deben la parte de Carlos (30,00 €) y la de Ana (20,00 €)');
    expect(
      uncoverText([
        { name: 'Carlos', amount: 30 },
        { name: 'Ana', amount: 20 },
        { name: 'Lucía', amount: 10 },
      ]),
    ).toBe(
      'de lo que te deben la parte de Carlos (30,00 €), la de Ana (20,00 €) y la de Lucía (10,00 €)',
    );
    expect(uncoverText([])).toBe('');
  });
});
