// «Validar» de la pantalla Mes (migración 0011): repasar los pagos del mes contra el extracto del
// banco. Cada pago validado deja de salir en la lista. Solo es una marca: no cambia ningún cálculo.
import type { Category, Movement } from './types';

type Validatable = Pick<Movement, 'id' | 'category_id' | 'date' | 'validated' | 'created_at'>;

export interface ValidationItem<M extends Validatable = Movement> {
  movement: M;
  /** Nombre de su categoría (no el grupo de pagos ni la superhucha). */
  categoryName: string;
}

/**
 * Pagos del mes aún sin validar, del más antiguo al más reciente: por fecha y, el mismo día, por
 * orden de alta (`created_at`). Cada uno con el nombre de su categoría.
 */
export function validationList<M extends Validatable>(
  movements: readonly M[],
  categories: readonly Pick<Category, 'id' | 'name'>[],
): ValidationItem<M>[] {
  const names = new Map(categories.map((c) => [c.id, c.name]));
  return movements
    .filter((m) => !m.validated)
    .slice()
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.created_at.localeCompare(b.created_at) ||
        a.id.localeCompare(b.id),
    )
    .map((movement) => ({ movement, categoryName: names.get(movement.category_id) ?? '' }));
}

/** «Quedan 3 por validar» · «Todo validado». */
export function validationCountText(pending: number): string {
  if (pending === 0) return 'Todo validado';
  return pending === 1 ? 'Queda 1 por validar' : `Quedan ${pending} por validar`;
}
