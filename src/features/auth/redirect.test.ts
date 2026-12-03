import { describe, expect, it } from 'vitest';
import { safeRedirect } from './redirect';

describe('safeRedirect (a dónde volver tras el login)', () => {
  it('devuelve la ruta interna de la que venía, con query y hash', () => {
    expect(safeRedirect('/mes/202612')).toBe('/mes/202612');
    expect(safeRedirect('/banco?x=1#y')).toBe('/banco?x=1#y');
  });

  it('sin ruta o con algo que no es texto, va a la raíz', () => {
    expect(safeRedirect(undefined)).toBe('/');
    expect(safeRedirect(null)).toBe('/');
    expect(safeRedirect(42)).toBe('/');
    expect(safeRedirect('')).toBe('/');
  });

  it('rechaza URLs externas o protocol-relative', () => {
    expect(safeRedirect('https://evil.example')).toBe('/');
    expect(safeRedirect('//evil.example')).toBe('/');
    expect(safeRedirect('/\\evil.example')).toBe('/');
    expect(safeRedirect('mes/202612')).toBe('/');
  });

  it('no vuelve al propio login', () => {
    expect(safeRedirect('/login')).toBe('/');
    expect(safeRedirect('/login?x=1')).toBe('/');
  });
});
