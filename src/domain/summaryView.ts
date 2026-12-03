// Presentación del resumen del mes (spec 01 §3 y spec 03): colores y aviso de arrastre.
import { r2 } from './money';
import type { Summary } from './types';

export type Tone = 'ok' | 'bad';

export interface SummaryTones {
  fijos: Tone;
  opcionales: Tone;
  ahorro: Tone;
  resto: Tone;
}

const tone = (ok: boolean): Tone => (ok ? 'ok' : 'bad');

/**
 * Fijos y opcionales: verde si real ≤ esperado. Resto: verde si ≥ 0.
 * Ahorro: verde si el ahorro del mes cumple el objetivo (≥ `settings.savings_default`).
 */
export function summaryTone(
  s: Pick<Summary, 'expected' | 'real' | 'savings'>,
  savingsDefault: number,
): SummaryTones {
  return {
    fijos: tone(s.real.fijos <= s.expected.fijos),
    opcionales: tone(s.real.opcionales <= s.expected.opcionales),
    ahorro: tone(r2(s.savings) >= r2(savingsDefault)),
    resto: tone(s.real.resto >= 0),
  };
}

/**
 * ¿El arrastre guardado ya no coincide con el resto actual del mes anterior?
 * `previousResto` es null si no hay mes anterior: entonces el arrastre se puso a mano y no se avisa.
 */
export function carryMismatch(carryOver: number, previousResto: number | null): boolean {
  if (previousResto === null) return false;
  return r2(carryOver) !== r2(previousResto);
}
