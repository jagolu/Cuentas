import { describe, expect, it } from 'vitest';
import {
  backupFileName,
  categoryToForm,
  emptyCategoryForm,
  emptyRecurringForm,
  groupRecurringByCategory,
  jarGroupSuggestions,
  monthInputToYm,
  nextSort,
  parseCategoryForm,
  parseGeneralSettings,
  parseRecurringForm,
  poolSuggestions,
  recurringToForm,
  ymToMonthInput,
} from './settingsForms';
import type { Category, Recurring } from './types';

const cat = (id: string, name: string, extra: Partial<Category> = {}): Category => ({
  id,
  name,
  grp: 'opcional',
  budget: 0,
  pool: null,
  external: false,
  sort: 0,
  active: true,
  month_id: null,
  ...extra,
});

const rec = (id: string, category_id: string, sort: number, extra: Partial<Recurring> = {}) =>
  ({
    id,
    category_id,
    concept: id,
    amount: 10,
    installments: null,
    start_ym: null,
    initial_status: 'previsto' as const,
    jar_group: null,
    deferred: false,
    initial_balance: 0,
    active: true,
    sort,
    ...extra,
  }) satisfies Recurring;

describe('parseGeneralSettings', () => {
  it('lee base y ahorro con formato es-ES', () => {
    expect(parseGeneralSettings({ base_income: '2.393,00', savings_default: '500,5' })).toEqual({
      ok: true,
      value: { base_income: 2393, savings_default: 500.5 },
    });
  });

  it('no admite vacíos ni negativos', () => {
    expect(parseGeneralSettings({ base_income: '', savings_default: '-1' })).toEqual({
      ok: false,
      errors: { base_income: 'Escribe un importe.', savings_default: 'No puede ser negativo.' },
    });
  });
});

describe('formulario de categoría', () => {
  const comida = cat('c1', 'Comida', { sort: 3, budget: 250, pool: 'Casa' });
  const cafes = cat('c2', 'Cafés', { sort: 7, pool: 'Javi' });
  const all = [comida, cafes];

  it('una nueva va al final, opcional, activa y sin bolsa', () => {
    expect(emptyCategoryForm(all)).toEqual({
      name: '',
      grp: 'opcional',
      budget: '',
      pool: '',
      external: false,
      active: true,
      sort: '8',
    });
  });

  it('ida y vuelta de una categoría existente', () => {
    const form = categoryToForm(comida);
    expect(form.budget).toBe('250,00');
    expect(form.pool).toBe('Casa');
    expect(parseCategoryForm(form, all, comida.id)).toEqual({
      ok: true,
      value: {
        name: 'Comida',
        grp: 'opcional',
        budget: 250,
        pool: 'Casa',
        external: false,
        active: true,
        sort: 3,
      },
    });
  });

  it('presupuesto vacío = 0, bolsa vacía = null y recorta espacios', () => {
    const r = parseCategoryForm(
      { ...emptyCategoryForm(all), name: '  Gato ', pool: '   ', budget: '' },
      all,
    );
    expect(r).toMatchObject({ ok: true, value: { name: 'Gato', budget: 0, pool: null } });
  });

  it('errores: nombre vacío o repetido, presupuesto negativo, orden no entero', () => {
    expect(
      parseCategoryForm(
        { ...emptyCategoryForm(all), name: 'cafés', budget: '-5', sort: '1,5' },
        all,
      ),
    ).toEqual({
      ok: false,
      errors: {
        name: 'Ya hay una categoría con ese nombre.',
        budget: 'No puede ser negativo.',
        sort: 'Escribe un número entero.',
      },
    });
    expect(parseCategoryForm({ ...emptyCategoryForm(all), name: ' ' }, all)).toMatchObject({
      ok: false,
      errors: { name: 'Escribe un nombre.' },
    });
  });

  it('las bolsas existentes se sugieren sin repetir y ordenadas', () => {
    expect(poolSuggestions([comida, cafes, cat('c3', 'Jueguitos', { pool: 'Javi' })])).toEqual([
      'Casa',
      'Javi',
    ]);
  });
});

describe('formulario de recurrente', () => {
  it('uno nuevo no es hucha y la cuota 1 propuesta es el mes indicado', () => {
    expect(emptyRecurringForm('c1', 202612)).toEqual({
      concept: '',
      category_id: 'c1',
      amount: '',
      isFund: false,
      installments: '',
      start_ym: '2026-12',
      jar_group: '',
      deferred: false,
      initial_balance: '',
      initial_status: 'previsto',
      active: true,
    });
  });

  it('una hucha: N cuotas, mes de la cuota 1, superhucha y estado al nacer', () => {
    const hucha = rec('Hucha pienso', 'c1', 0, {
      amount: 36,
      installments: 2,
      start_ym: 202612,
      jar_group: 'Mascotas',
      initial_status: 'interno',
    });
    const form = recurringToForm(hucha, 202701);
    expect(form).toMatchObject({
      isFund: true,
      installments: '2',
      start_ym: '2026-12',
      jar_group: 'Mascotas',
      initial_status: 'interno',
    });
    expect(parseRecurringForm({ ...form, jar_group: '  Mascotas ' })).toEqual({
      ok: true,
      value: {
        concept: 'Hucha pienso',
        category_id: 'c1',
        amount: 36,
        installments: 2,
        start_ym: 202612,
        initial_status: 'interno',
        jar_group: 'Mascotas',
        deferred: false,
        initial_balance: 0,
        active: true,
      },
    });
  });

  it('si no es hucha, se descartan cuotas, mes y superhucha', () => {
    const r = parseRecurringForm({
      ...emptyRecurringForm('c1', 202612),
      concept: ' Netflix ',
      amount: '12,99',
      installments: '3',
      jar_group: 'Mascotas',
      initial_status: 'cobrado',
    });
    expect(r).toEqual({
      ok: true,
      value: {
        concept: 'Netflix',
        category_id: 'c1',
        amount: 12.99,
        installments: null,
        start_ym: null,
        initial_status: 'cobrado',
        jar_group: null,
        deferred: false,
        initial_balance: 0,
        active: true,
      },
    });
  });

  it('pago aplazado: ida y vuelta con la hucha', () => {
    const furbo = rec('Furbo', 'c1', 0, {
      amount: 3.2,
      installments: 12,
      start_ym: 202609,
      deferred: true,
    });
    const form = recurringToForm(furbo, 202612);
    expect(form).toMatchObject({ isFund: true, deferred: true });
    expect(parseRecurringForm(form)).toMatchObject({
      ok: true,
      value: { installments: 12, start_ym: 202609, deferred: true },
    });
  });

  it('F13: saldo inicial de la hucha (vacío = 0, es-ES, nunca negativo)', () => {
    const hucha = {
      ...emptyRecurringForm('c1', 202612),
      concept: 'Hucha vacuna Quasi',
      amount: '4,50',
      isFund: true,
      installments: '12',
      start_ym: '2026-01',
    };
    const parse = (initial_balance: string) => parseRecurringForm({ ...hucha, initial_balance });
    expect(parse('')).toMatchObject({ ok: true, value: { initial_balance: 0 } });
    expect(parse('12,5')).toMatchObject({ ok: true, value: { initial_balance: 12.5 } });
    expect(parse('1.234,56')).toMatchObject({ ok: true, value: { initial_balance: 1234.56 } });
    expect(parse('-5')).toMatchObject({
      ok: false,
      errors: { initial_balance: 'El saldo inicial no puede ser negativo.' },
    });
    expect(parse('abc')).toMatchObject({
      ok: false,
      errors: { initial_balance: 'Escribe un importe.' },
    });
    // Ida y vuelta: 45 → "45,00" → 45.
    const quasi = rec('Hucha vacuna Quasi', 'c1', 0, {
      amount: 4.5,
      installments: 12,
      start_ym: 202601,
      initial_balance: 45,
    });
    const form = recurringToForm(quasi, 202612);
    expect(form.initial_balance).toBe('45,00');
    expect(parseRecurringForm(form)).toMatchObject({ ok: true, value: { initial_balance: 45 } });
  });

  it('saldo inicial: se guarda 0 si no es hucha o es un pago aplazado (y no se valida)', () => {
    const base = {
      ...emptyRecurringForm('c1', 202612),
      concept: 'Furbo',
      amount: '3,20',
      installments: '12',
      initial_balance: '-5',
    };
    expect(parseRecurringForm({ ...base, isFund: true, deferred: true })).toMatchObject({
      ok: true,
      value: { initial_balance: 0 },
    });
    expect(parseRecurringForm({ ...base, isFund: false })).toMatchObject({
      ok: true,
      value: { initial_balance: 0 },
    });
  });

  it('pago aplazado sin hucha se descarta', () => {
    const r = parseRecurringForm({
      ...emptyRecurringForm('c1', 202612),
      concept: 'Netflix',
      amount: '8,99',
      deferred: true,
    });
    expect(r).toMatchObject({ ok: true, value: { installments: null, deferred: false } });
  });

  it('las superhuchas existentes se sugieren sin repetir y ordenadas', () => {
    expect(
      jarGroupSuggestions([
        rec('a', 'c1', 0, { jar_group: 'Mascotas' }),
        rec('b', 'c1', 1, { jar_group: ' Coche ' }),
        rec('c', 'c1', 2, { jar_group: 'Mascotas' }),
        rec('d', 'c1', 3),
      ]),
    ).toEqual(['Coche', 'Mascotas']);
  });

  it('errores: concepto, categoría, importe 0, cuotas < 2 y mes vacío', () => {
    expect(
      parseRecurringForm({
        concept: '',
        category_id: '',
        amount: '0',
        isFund: true,
        installments: '1',
        start_ym: '',
        jar_group: '',
        deferred: false,
        initial_balance: '',
        initial_status: 'previsto',
        active: true,
      }),
    ).toEqual({
      ok: false,
      errors: {
        concept: 'Escribe un concepto.',
        category_id: 'Elige una categoría.',
        amount: 'El importe no puede ser 0.',
        installments: 'Una hucha tiene al menos 2 cuotas.',
        start_ym: 'Elige el mes de la cuota 1.',
      },
    });
  });
});

describe('utilidades', () => {
  it('nextSort: el mayor + 1, o 0 si no hay nada', () => {
    expect(nextSort([])).toBe(0);
    expect(nextSort([{ sort: 4 }, { sort: 9 }, { sort: 2 }])).toBe(10);
  });

  it('meses para <input type="month">', () => {
    expect(ymToMonthInput(202601)).toBe('2026-01');
    expect(monthInputToYm('2027-03')).toBe(202703);
    expect(monthInputToYm('')).toBeNull();
    expect(monthInputToYm('2027-13')).toBeNull();
  });

  it('agrupa recurrentes por categoría en el orden de las categorías', () => {
    const gato = cat('g', 'Gato', { sort: 9 });
    const casa = cat('k', 'Casa', { sort: 1 });
    const vacia = cat('v', 'Vacía', { sort: 5 });
    const groups = groupRecurringByCategory(
      [rec('pipeta', 'g', 2), rec('luz', 'k', 0), rec('churus', 'g', 1), rec('huérfano', 'x', 0)],
      [gato, vacia, casa],
    );
    expect(groups.map((g) => [g.category.name, g.items.map((r) => r.id)])).toEqual([
      ['Casa', ['luz']],
      ['Gato', ['churus', 'pipeta']],
    ]);
  });

  it('nombre del fichero de copia con la fecha local', () => {
    expect(backupFileName(new Date(2026, 11, 3, 23, 59))).toBe('cuentas-2026-12-03.json');
  });
});
