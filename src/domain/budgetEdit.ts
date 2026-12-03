// Editar `prevision` y `original` de una categoría en un mes (spec 03, detalle de categoría).
import { parseAmount, r2 } from './money';
import type { BudgetValues } from './types';

type Field = keyof BudgetValues;

export interface BudgetPatchResult {
  /** Solo los campos que cambian; vacío si hay errores. */
  patch: Partial<BudgetValues>;
  errors: Partial<Record<Field, string>>;
  /** Hay algo que guardar (y todo es válido). */
  changed: boolean;
}

/** Valida los textos de los dos campos y calcula qué hay que guardar. */
export function budgetPatch(current: BudgetValues, text: Record<Field, string>): BudgetPatchResult {
  const patch: Partial<BudgetValues> = {};
  const errors: Partial<Record<Field, string>> = {};
  for (const field of ['prevision', 'original'] as const) {
    const n = parseAmount(text[field]);
    if (!Number.isFinite(n)) errors[field] = 'Escribe un importe.';
    else if (n < 0) errors[field] = 'No puede ser negativo.';
    else if (r2(n) !== r2(current[field])) patch[field] = r2(n);
  }
  if (Object.keys(errors).length > 0) return { patch: {}, errors, changed: false };
  return { patch, errors, changed: Object.keys(patch).length > 0 };
}
