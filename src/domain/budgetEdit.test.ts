import { describe, expect, it } from 'vitest';
import { budgetPatch } from './budgetEdit';

const cafes = { prevision: 30, original: 30 };

describe('budgetPatch · editar presupuesto de una categoría en el mes', () => {
  it('sin cambios → patch vacío y sin errores', () => {
    expect(budgetPatch(cafes, { prevision: '30,00', original: '30' })).toEqual({
      patch: {},
      errors: {},
      changed: false,
    });
  });

  it('subir la previsión de Cafés de 30 a 50: solo cambia prevision', () => {
    expect(budgetPatch(cafes, { prevision: '50', original: '30,00' })).toEqual({
      patch: { prevision: 50 },
      errors: {},
      changed: true,
    });
  });

  it('acepta formato español y redondea a 2 decimales', () => {
    const r = budgetPatch(
      { prevision: 0, original: 1428 },
      { prevision: '12,505', original: '1.428,61' },
    );
    expect(r.patch).toEqual({ prevision: 12.51, original: 1428.61 });
  });

  it('poner Jueguitos a 0 es válido (spec 01: "ya no voy a gastar más")', () => {
    expect(
      budgetPatch({ prevision: 100, original: 100 }, { prevision: '0', original: '100' }).patch,
    ).toEqual({
      prevision: 0,
    });
  });

  it('vacío, texto o negativo son errores y no generan patch', () => {
    const r = budgetPatch(cafes, { prevision: '', original: '-5' });
    expect(r.errors).toEqual({
      prevision: 'Escribe un importe.',
      original: 'No puede ser negativo.',
    });
    expect(r.patch).toEqual({});
    expect(r.changed).toBe(false);
    expect(budgetPatch(cafes, { prevision: 'abc', original: '30' }).errors.prevision).toBe(
      'Escribe un importe.',
    );
  });

  it('si un campo es erróneo no se guarda el otro aunque haya cambiado', () => {
    const r = budgetPatch(cafes, { prevision: '50', original: 'x' });
    expect(r.changed).toBe(false);
    expect(r.patch).toEqual({});
  });
});
