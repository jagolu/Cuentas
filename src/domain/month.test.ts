import { describe, expect, it } from 'vitest';
import { indexToYm, ymAdd, ymFirstDay, ymFromDate, ymLabel, ymToIndex } from './month';

describe('ymFromDate', () => {
  it('convierte una fecha en el entero YYYYMM', () => {
    expect(ymFromDate(new Date(2026, 11, 3))).toBe(202612);
  });

  it('rellena los meses de un dígito (enero = 01)', () => {
    expect(ymFromDate(new Date(2027, 0, 31))).toBe(202701);
  });

  it('usa la fecha local, no UTC (último minuto del año)', () => {
    expect(ymFromDate(new Date(2026, 11, 31, 23, 59))).toBe(202612);
  });
});

describe('ymAdd', () => {
  it('suma y resta meses cruzando años', () => {
    expect(ymAdd(202612, 1)).toBe(202701);
    expect(ymAdd(202701, -1)).toBe(202612);
    expect(ymAdd(202601, 24)).toBe(202801);
    expect(ymAdd(202603, -15)).toBe(202412);
  });

  it('ymToIndex e indexToYm son inversas', () => {
    expect(indexToYm(ymToIndex(202611))).toBe(202611);
  });
});

describe('ymLabel y ymFirstDay', () => {
  it('nombra el mes en español', () => {
    expect(ymLabel(202612)).toBe('diciembre 2026');
    expect(ymLabel(202701)).toBe('enero 2027');
  });

  it('da el día 1 en formato ISO', () => {
    expect(ymFirstDay(202603)).toBe('2026-03-01');
  });
});
