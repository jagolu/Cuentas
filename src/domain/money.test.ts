import { describe, expect, it } from 'vitest';
import { eur, parseAmount, r2, sumBy } from './money';

describe('r2', () => {
  it('redondea a 2 decimales evitando errores de coma flotante', () => {
    expect(r2(0.1 + 0.2)).toBe(0.3);
    expect(r2(1.005)).toBe(1.01);
    expect(r2(-57.684)).toBe(-57.68);
  });
});

describe('sumBy', () => {
  it('suma con redondeo e ignora valores vacíos', () => {
    expect(sumBy([0.1, 0.2, 0.3])).toBe(0.6);
    expect(sumBy([{ a: 10.5 }, { a: 2.25 }], (x) => x.a)).toBe(12.75);
    expect(sumBy([])).toBe(0);
  });
});

describe('parseAmount', () => {
  it('acepta formato español', () => {
    expect(parseAmount('1.234,56')).toBe(1234.56);
    expect(parseAmount('12,5')).toBe(12.5);
    expect(parseAmount('-8.01')).toBe(-8.01);
    expect(parseAmount('-8')).toBe(-8);
    expect(parseAmount('20 €')).toBe(20);
    expect(parseAmount(12.5)).toBe(12.5);
  });

  it('un texto vacío no es un importe válido', () => {
    expect(parseAmount('')).toBeNaN();
    expect(parseAmount('   ')).toBeNaN();
    expect(parseAmount(null)).toBeNaN();
  });
});

describe('eur', () => {
  it('formatea en es-ES con 2 decimales y € detrás', () => {
    expect(eur(12.5)).toBe('12,50 €');
    expect(eur(-57.68)).toBe('-57,68 €');
    expect(eur(12345.6)).toBe('12.345,60 €');
    expect(eur(Number.NaN)).toBe('0,00 €');
  });
});
