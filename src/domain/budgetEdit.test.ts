import { describe, expect, it } from 'vitest';
import { budgetPatch } from './budgetEdit';

const cafes = { prevision: 30 };

describe('budgetPatch · editar el presupuesto previsto de una categoría en el mes', () => {
  it('sin cambios → patch vacío y sin errores', () => {
    expect(budgetPatch(cafes, { prevision: '30,00' })).toEqual({
      patch: {},
      errors: {},
      changed: false,
    });
  });

  it('subir la previsión de Cafés de 30 a 50', () => {
    expect(budgetPatch(cafes, { prevision: '50' })).toEqual({
      patch: { prevision: 50 },
      errors: {},
      changed: true,
    });
  });

  it('acepta formato español y redondea a 2 decimales', () => {
    expect(budgetPatch({ prevision: 0 }, { prevision: '1.428,605' }).patch).toEqual({
      prevision: 1428.61,
    });
  });

  it('poner Jueguitos a 0 es válido (spec 01: "ya no voy a gastar más")', () => {
    expect(budgetPatch({ prevision: 100 }, { prevision: '0' }).patch).toEqual({ prevision: 0 });
  });

  it('vacío, texto o negativo son errores y no generan patch', () => {
    expect(budgetPatch(cafes, { prevision: '' })).toEqual({
      patch: {},
      errors: { prevision: 'Escribe un importe.' },
      changed: false,
    });
    expect(budgetPatch(cafes, { prevision: 'abc' }).errors.prevision).toBe('Escribe un importe.');
    expect(budgetPatch(cafes, { prevision: '-5' }).errors.prevision).toBe('No puede ser negativo.');
  });
});
