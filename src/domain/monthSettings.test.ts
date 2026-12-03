import { describe, expect, it } from 'vitest';
import { monthSettingsPatch } from './monthSettings';

// Diciembre 2026 real (spec 06 D): base 2.393, ahorro 300, arrastre +134,38.
const dic = { base_income: 2393, savings: 300, carry_over: 134.38 };
const text = (v: Partial<Record<keyof typeof dic, string>> = {}) => ({
  base_income: '2.393,00',
  savings: '300,00',
  carry_over: '134,38',
  ...v,
});

describe('monthSettingsPatch · ajustes del mes', () => {
  it('sin cambios → nada que guardar', () => {
    expect(monthSettingsPatch(dic, text())).toEqual({ patch: {}, errors: {}, changed: false });
  });

  it('subir el ahorro a 500 cambia solo savings', () => {
    expect(monthSettingsPatch(dic, text({ savings: '500' }))).toEqual({
      patch: { savings: 500 },
      errors: {},
      changed: true,
    });
  });

  it('el arrastre puede ser negativo (me pasé el mes anterior: −3,11)', () => {
    expect(monthSettingsPatch(dic, text({ carry_over: '-3,11' })).patch).toEqual({
      carry_over: -3.11,
    });
  });

  it('acepta 1.234,56 y redondea a 2 decimales', () => {
    expect(
      monthSettingsPatch(dic, text({ base_income: '2.400,005', carry_over: '0' })).patch,
    ).toEqual({ base_income: 2400.01, carry_over: 0 });
  });

  it('base y ahorro no pueden ser negativos; campos vacíos son errores', () => {
    const r = monthSettingsPatch(dic, { base_income: '-1', savings: '-50', carry_over: '' });
    expect(r).toEqual({
      patch: {},
      errors: {
        base_income: 'No puede ser negativa.',
        savings: 'No puede ser negativo.',
        carry_over: 'Escribe un importe.',
      },
      changed: false,
    });
  });
});
