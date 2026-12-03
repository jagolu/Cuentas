import { describe, expect, it } from 'vitest';
import { installmentNumber, recurringConcept } from './installments';

describe('installmentNumber', () => {
  it('cuenta desde start_ym y es cíclico', () => {
    expect(installmentNumber(202612, 202612, 2)).toBe(1);
    expect(installmentNumber(202701, 202612, 2)).toBe(2);
    expect(installmentNumber(202702, 202612, 2)).toBe(1);
    expect(installmentNumber(202612, 202601, 12)).toBe(12);
    expect(installmentNumber(202701, 202601, 12)).toBe(1);
  });

  it('antes del inicio también cicla', () => {
    expect(installmentNumber(202611, 202612, 2)).toBe(2);
    expect(installmentNumber(202611, 202612, 3)).toBe(3);
  });

  it('sin cuotas o sin inicio no hay contador', () => {
    expect(installmentNumber(202612, null, 12)).toBeNull();
    expect(installmentNumber(202612, 202601, null)).toBeNull();
  });
});

describe('recurringConcept', () => {
  it('añade "(k/N)" solo a las huchas', () => {
    expect(recurringConcept({ concept: 'Furbo', installments: 12, start_ym: 202609 }, 202612)).toBe(
      'Furbo (4/12)',
    );
    expect(
      recurringConcept({ concept: 'Netflix', installments: null, start_ym: null }, 202612),
    ).toBe('Netflix');
  });
});
