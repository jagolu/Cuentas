// Categorías solo para un mes (p. ej. «Viaje», 150 €): se crean desde la pantalla Mes.
import { amountText, parseAmount, r2 } from './money';
import type { BudgetValues, Category, Group } from './types';

export interface MonthCategoryFormValues {
  name: string;
  grp: Group;
  budget: string;
}

export interface MonthCategoryFields {
  name: string;
  grp: Group;
  budget: number;
}

export type MonthCategoryFormResult =
  | { ok: true; value: MonthCategoryFields }
  | { ok: false; errors: Partial<Record<keyof MonthCategoryFormValues, string>> };

export const emptyMonthCategoryForm = (grp: Group = 'opcional'): MonthCategoryFormValues => ({
  name: '',
  grp,
  budget: '',
});

export const monthCategoryToForm = (c: Pick<Category, 'name' | 'grp' | 'budget'>) => ({
  name: c.name,
  grp: c.grp,
  budget: amountText(c.budget),
});

/**
 * Valida el formulario. `categories`: las que se ven en el mes (no se puede repetir nombre);
 * `selfId`: la que se edita. El presupuesto es ≥ 0 y vacío cuenta como 0.
 */
export function parseMonthCategoryForm(
  v: MonthCategoryFormValues,
  categories: readonly Pick<Category, 'id' | 'name'>[],
  selfId?: string,
): MonthCategoryFormResult {
  const errors: Partial<Record<keyof MonthCategoryFormValues, string>> = {};
  const name = v.name.trim();
  const key = name.toLocaleLowerCase('es');
  if (!name) errors.name = 'Escribe un nombre.';
  else if (
    categories.some((c) => c.id !== selfId && c.name.trim().toLocaleLowerCase('es') === key)
  ) {
    errors.name = 'Ya hay una categoría con ese nombre este mes.';
  }

  let budget = 0;
  if (v.budget.trim() !== '') {
    const n = parseAmount(v.budget);
    if (!Number.isFinite(n)) errors.budget = 'Escribe un importe.';
    else if (n < 0) errors.budget = 'No puede ser negativo.';
    else budget = r2(n);
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { name, grp: v.grp, budget } };
}

/**
 * Presupuesto del mes de una categoría del mes al guardarla: original y previsto son el
 * presupuesto. Al editar sin cambiar el presupuesto devuelve null, para no pisar un previsto
 * ajustado a mano.
 */
export function monthCategoryBudget(budget: number, previous?: number): BudgetValues | null {
  if (previous !== undefined && r2(previous) === r2(budget)) return null;
  return { original: r2(budget), prevision: r2(budget) };
}
