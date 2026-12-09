// «Validar» de la pantalla Mes: repasar los pagos del mes contra el extracto del banco. Cada pago
// validado deja de salir en la lista. No se guarda en ningún sitio: cada vez que se abre «Validar»
// se empieza de cero, con todos los pagos del mes. No cambia ningún cálculo.
import type { Category, Movement } from './types';

type Validatable = Pick<Movement, 'id' | 'category_id' | 'date' | 'created_at' | 'status'>;

export interface ValidationItem<M extends Validatable = Movement> {
  movement: M;
  /** Nombre de su categoría (no el grupo de pagos ni la superhucha). */
  categoryName: string;
}

/**
 * Pagos del mes que faltan por validar en esta ronda (`validatedIds`: los ya validados desde que se
 * abrió «Validar»), del más antiguo al más reciente: por fecha y, el mismo día, por orden de alta
 * (`created_at`). Los previstos van al final (aún no están en el banco), con el mismo orden entre
 * ellos. Cada uno con el nombre de su categoría.
 */
export function validationList<M extends Validatable>(
  movements: readonly M[],
  categories: readonly Pick<Category, 'id' | 'name'>[],
  validatedIds: ReadonlySet<string> = new Set(),
): ValidationItem<M>[] {
  const names = new Map(categories.map((c) => [c.id, c.name]));
  return movements
    .filter((m) => !validatedIds.has(m.id))
    .sort(
      (a, b) =>
        Number(a.status === 'previsto') - Number(b.status === 'previsto') ||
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
