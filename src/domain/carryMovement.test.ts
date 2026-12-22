import { describe, expect, it } from 'vitest';
import { carriedConcept, carryCategory, carryTargetMonth, planCarry } from './carryMovement';

const cat = (id: string, name: string) => ({ id, name });
const enero = { id: 'ene', ym: 202701, closed: false };

describe('carryTargetMonth', () => {
  it('solo el mes siguiente, abierto y sin cerrar', () => {
    expect(carryTargetMonth(202612, enero)).toBe(enero);
    expect(carryTargetMonth(202612, null)).toBeNull();
    expect(carryTargetMonth(202612, { ...enero, closed: true })).toBeNull();
    expect(carryTargetMonth(202611, enero)).toBeNull();
  });
});

describe('carriedConcept', () => {
  it('añade "Mes pasado" al final una sola vez', () => {
    expect(carriedConcept('Netflix')).toBe('Netflix Mes pasado');
    expect(carriedConcept('Netflix Mes pasado')).toBe('Netflix Mes pasado');
  });
});

describe('carryCategory', () => {
  const target = [cat('comida', 'Comida'), cat('viaje-ene', 'Viaje'), cat('aj', 'Ajustes')];
  it('la misma; si no, la que se llame igual; si no, Ajustes', () => {
    expect(carryCategory(cat('comida', 'Comida'), target)?.id).toBe('comida');
    expect(carryCategory(cat('viaje-dic', ' viaje '), target)?.id).toBe('viaje-ene');
    expect(carryCategory(cat('boda', 'Boda'), target)?.id).toBe('aj');
    expect(carryCategory(cat('boda', 'Boda'), [cat('comida', 'Comida')])).toBeNull();
  });
});

describe('planCarry', () => {
  it('pasa al día 1 del mes de destino', () => {
    expect(
      planCarry({ status: 'previsto', concept: 'Renfe' }, cat('bus', 'Bus'), enero, [
        cat('bus', 'Bus'),
      ]),
    ).toEqual({
      ok: true,
      value: {
        month_id: 'ene',
        category_id: 'bus',
        date: '2027-01-01',
        concept: 'Renfe Mes pasado',
      },
    });
  });
  it('falla si no está previsto o no hay categoría de destino', () => {
    const bus = cat('bus', 'Bus');
    expect(planCarry({ status: 'cobrado', concept: 'x' }, bus, enero, [bus]).ok).toBe(false);
    expect(planCarry({ status: 'previsto', concept: 'x' }, bus, enero, []).ok).toBe(false);
  });
});
