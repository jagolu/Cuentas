// Propagar el presupuesto mensual de una categoría (Ajustes) a los meses ya abiertos.
import type { Category } from '../domain';
import { categoryBudgetUpdates, ymFromDate } from '../domain';
import type { Repo } from './Repo';

/**
 * Recalcula `original` y `prevision` de la categoría en los meses abiertos desde `fromYm`
 * (por defecto, el mes actual) que no estén cerrados. Devuelve cuántos meses se tocaron.
 */
export async function applyCategoryBudget(
  repo: Repo,
  category: Pick<Category, 'id' | 'budget' | 'active'>,
  fromYm: number = ymFromDate(),
): Promise<number> {
  const [months, recurring] = await Promise.all([repo.listMonths(), repo.listRecurring()]);
  const updates = categoryBudgetUpdates(category, recurring, months, fromYm);
  for (const u of updates) await repo.saveBudget(u.month_id, category.id, u.values);
  return updates.length;
}
