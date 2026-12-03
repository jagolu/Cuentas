// Ajustes del mes (⚙, spec 03): base, ahorro y arrastre editables.
import { parseAmount, r2 } from './money';
import type { MonthTotals } from './types';

type Field = keyof MonthTotals;

export interface MonthSettingsResult {
  /** Solo los campos que cambian; vacío si hay errores. */
  patch: Partial<MonthTotals>;
  errors: Partial<Record<Field, string>>;
  changed: boolean;
}

/** Mensaje si el valor no es válido. El arrastre puede ser negativo (el mes anterior se pasó). */
const NEGATIVE: Partial<Record<Field, string>> = {
  base_income: 'No puede ser negativa.',
  savings: 'No puede ser negativo.',
};

export function monthSettingsPatch(
  current: MonthTotals,
  text: Record<Field, string>,
): MonthSettingsResult {
  const patch: Partial<MonthTotals> = {};
  const errors: Partial<Record<Field, string>> = {};
  for (const field of ['base_income', 'savings', 'carry_over'] as const) {
    const n = parseAmount(text[field]);
    const negative = NEGATIVE[field];
    if (!Number.isFinite(n)) errors[field] = 'Escribe un importe.';
    else if (n < 0 && negative) errors[field] = negative;
    else if (r2(n) !== r2(current[field])) patch[field] = r2(n);
  }
  if (Object.keys(errors).length > 0) return { patch: {}, errors, changed: false };
  return { patch, errors, changed: Object.keys(patch).length > 0 };
}
