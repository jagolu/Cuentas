// Editar `prevision` de una categoría en un mes (spec 03, detalle de categoría).
// El `original` no se edita en el mes: sale del presupuesto mensual de Ajustes.
import { parseAmount, r2 } from './money';
import type { BudgetValues } from './types';

export interface BudgetPatchResult {
  /** Solo los campos que cambian; vacío si hay errores. */
  patch: Partial<Pick<BudgetValues, 'prevision'>>;
  errors: { prevision?: string };
  /** Hay algo que guardar (y todo es válido). */
  changed: boolean;
}

/** Valida el texto del presupuesto previsto y calcula qué hay que guardar. */
export function budgetPatch(
  current: Pick<BudgetValues, 'prevision'>,
  text: { prevision: string },
): BudgetPatchResult {
  const n = parseAmount(text.prevision);
  if (!Number.isFinite(n)) {
    return { patch: {}, errors: { prevision: 'Escribe un importe.' }, changed: false };
  }
  if (n < 0) return { patch: {}, errors: { prevision: 'No puede ser negativo.' }, changed: false };
  if (r2(n) === r2(current.prevision)) return { patch: {}, errors: {}, changed: false };
  return { patch: { prevision: r2(n) }, errors: {}, changed: true };
}
