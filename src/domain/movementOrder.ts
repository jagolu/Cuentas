// Orden de los pagos dentro de su categoría en la pantalla Mes (migración 0008).
import type { MonthMovementItem } from './movementMarks';
import type { Movement } from './types';

type Sortable = Pick<Movement, 'sort' | 'date' | 'created_at'>;

/** Orden del Mes: `sort`, después fecha y después `created_at` (orden de la plantilla). */
export function byMovementOrder(a: Sortable, b: Sortable): number {
  return (
    a.sort - b.sort || a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at)
  );
}

/**
 * `sort` de un movimiento nuevo (o que cambia de categoría): uno más que el mayor de su
 * categoría en ese mes, para que salga al final. 0 si la categoría está vacía.
 */
export function nextMovementSort(
  movements: readonly Pick<Movement, 'month_id' | 'category_id' | 'sort'>[],
  monthId: string,
  categoryId: string,
): number {
  let max = -1;
  for (const m of movements) {
    if (m.month_id === monthId && m.category_id === categoryId && m.sort > max) max = m.sort;
  }
  return max + 1;
}

/**
 * Mueve el elemento `index` (un pago o una superhucha entera) `delta` puestos. Fuera de los
 * límites devuelve la misma lista.
 */
export function moveMovementItem<T>(items: readonly T[], index: number, delta: number): T[] {
  const to = index + delta;
  if (index < 0 || index >= items.length || to < 0 || to >= items.length || delta === 0) {
    return items.slice();
  }
  const next = items.slice();
  next.splice(to, 0, ...next.splice(index, 1));
  return next;
}

/** Ids en el orden de la lista; las huchas de una superhucha y los pagos de un grupo quedan seguidos. */
export function movementItemIds(items: readonly MonthMovementItem[]): string[] {
  return items.flatMap((item) =>
    item.kind === 'movement' ? [item.movement.id] : item.movements.map((m) => m.id),
  );
}

/** Clave estable de un elemento de la lista (para React y para comparar órdenes). */
export function movementItemKey(item: MonthMovementItem): string {
  return item.kind === 'movement'
    ? item.movement.id
    : `${item.kind}:${item.name.toLocaleLowerCase('es')}`;
}
