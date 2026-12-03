import { describe, expect, it } from 'vitest';
import { ymFromDate } from './month';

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
