// Guardar una categoría solo para un mes, con su presupuesto en ese mes.
import type { Category, MonthCategoryFields } from '../domain';
import { monthCategoryBudget, nextSort } from '../domain';
import type { Repo } from './Repo';

/**
 * Crea (sin `existing`) o edita una categoría del mes. Al crearla va al final de su grupo y su
 * presupuesto del mes queda con original = previsto = presupuesto. Devuelve su id.
 */
export async function saveMonthCategory(
  repo: Repo,
  monthId: string,
  value: MonthCategoryFields,
  /** Las que se ven en el mes, para ponerla al final. */
  categories: readonly Pick<Category, 'sort'>[],
  existing?: Category,
): Promise<string> {
  const id = await repo.saveCategory(
    existing
      ? { ...existing, ...value }
      : {
          ...value,
          pool: null,
          external: false,
          active: true,
          sort: nextSort(categories),
          month_id: monthId,
        },
  );
  const budget = monthCategoryBudget(value.budget, existing?.budget);
  if (budget) await repo.saveBudget(monthId, id, budget);
  return id;
}
