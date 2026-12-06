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
  coverShare,
  coverShareError,
  groupAfterUncover,
  NEW_COVER_DEBT,
  newCoverDebt,
  parseCoverForm,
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
  const on = { on: true, debtId: 'carlos', newName: '', share: '30' };

  it('sin marcar no enlaza nada', () => {
    expect(parseCoverForm({ ...on, on: false, debtId: '' }, 60)).toEqual({ ok: true, value: null });
  });

  it('acepta "12,50" y devuelve la deuda y la parte', () => {
    expect(parseCoverForm({ ...on, share: '12,50' }, 60)).toEqual({
      ok: true,
      value: { debt_id: 'carlos', amount: 12.5 },
    });
  });

  it('pide la deuda y una parte válida', () => {
    expect(parseCoverForm({ ...on, debtId: '', share: '' }, 60)).toEqual({
      ok: false,
      errors: { debt: 'Elige quién te lo debe.', share: 'La parte tiene que ser mayor que 0.' },
    });
    expect(parseCoverForm({ ...on, share: '70' }, 60)).toEqual({
      ok: false,
      errors: { share: 'No puede ser mayor que el gasto (60,00 €).' },
    });
    expect(parseCoverForm(on, 20, 30)).toEqual({
      ok: false,
      errors: { share: 'Su parte (30,00 €) es mayor que el gasto.' },
    });
  });

  it('un ingreso enlazado no se guarda', () => {
    expect(parseCoverForm(on, -60, 30)).toEqual({
      ok: false,
      errors: { share: 'Un ingreso no se puede pagar por otra persona; quita antes el enlace.' },
    });
  });

  it('"+ Nueva persona…": pide un nombre que no esté ya en la lista', () => {
    const nueva = { ...on, debtId: NEW_COVER_DEBT, newName: ' Lucía ' };
    expect(parseCoverForm(nueva, 60, null, [carlos])).toEqual({
      ok: true,
      value: { new_debt_name: 'Lucía', amount: 30 },
    });
    expect(parseCoverForm({ ...nueva, newName: ' ' }, 60)).toEqual({
      ok: false,
      errors: { newName: 'Escribe su nombre.' },
    });
    expect(parseCoverForm({ ...nueva, newName: 'carlos' }, 60, null, [carlos])).toEqual({
      ok: false,
      errors: { newName: 'Ya hay una deuda con ese nombre: elígela en la lista.' },
    });
    // César es "debo": no sale en la lista, pero el nombre tampoco se puede repetir.
    expect(parseCoverForm({ ...nueva, newName: 'César' }, 60, null, [carlos, cesar])).toEqual({
      ok: false,
      errors: { newName: 'Ya hay una deuda con ese nombre.' },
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
    expect(parseCoverForm(on, Number.NaN).ok).toBe(true);
    expect(parseCoverForm({ ...on, share: '0' }, Number.NaN).ok).toBe(false);
  });
});
