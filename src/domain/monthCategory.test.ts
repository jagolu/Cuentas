import { describe, expect, it } from 'vitest';
import {
  emptyMonthCategoryForm,
  monthCategoryBudget,
  parseMonthCategoryForm,
} from './monthCategory';

const cats = [
  { id: 'c1', name: 'Cafés' },
  { id: 'v', name: 'Viaje' },
];

describe('emptyMonthCategoryForm', () => {
  it('nace en Opcionales salvo que se diga el grupo (fila de la vista PC)', () => {
    expect(emptyMonthCategoryForm()).toEqual({ name: '', grp: 'opcional', budget: '' });
    expect(emptyMonthCategoryForm('fijo')).toEqual({ name: '', grp: 'fijo', budget: '' });
  });
});

describe('parseMonthCategoryForm', () => {
  it('lee nombre, grupo y presupuesto con formato es-ES', () => {
    expect(
      parseMonthCategoryForm({ name: ' Regalos ', grp: 'opcional', budget: '1.234,5' }, cats),
    ).toEqual({ ok: true, value: { name: 'Regalos', grp: 'opcional', budget: 1234.5 } });
  });

  it('presupuesto vacío = 0', () => {
    const r = parseMonthCategoryForm({ name: 'Regalos', grp: 'fijo', budget: '' }, cats);
    expect(r).toEqual({ ok: true, value: { name: 'Regalos', grp: 'fijo', budget: 0 } });
  });

  it('nombre repetido en el mes (sin mirar mayúsculas), salvo ella misma', () => {
    expect(parseMonthCategoryForm({ name: 'viaje', grp: 'opcional', budget: '150' }, cats)).toEqual(
      { ok: false, errors: { name: 'Ya hay una categoría con ese nombre este mes.' } },
    );
    expect(
      parseMonthCategoryForm({ name: 'viaje', grp: 'opcional', budget: '150' }, cats, 'v').ok,
    ).toBe(true);
  });

  it('errores: sin nombre, importe raro o negativo', () => {
    expect(parseMonthCategoryForm({ name: '', grp: 'opcional', budget: 'abc' }, cats)).toEqual({
      ok: false,
      errors: { name: 'Escribe un nombre.', budget: 'Escribe un importe.' },
    });
    expect(parseMonthCategoryForm({ name: 'X', grp: 'opcional', budget: '-8' }, cats)).toEqual({
      ok: false,
      errors: { budget: 'No puede ser negativo.' },
    });
  });
});

describe('monthCategoryBudget', () => {
  it('al crear: original y previsto = presupuesto', () => {
    expect(monthCategoryBudget(150)).toEqual({ original: 150, prevision: 150 });
  });
  it('al editar con el mismo presupuesto no toca nada; si cambia, los dos', () => {
    expect(monthCategoryBudget(150, 150)).toBeNull();
    expect(monthCategoryBudget(200, 150)).toEqual({ original: 200, prevision: 200 });
  });
});
