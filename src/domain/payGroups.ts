// Grupos de pagos del Mes (migración 0009): varios pagos de una categoría en una línea azul.
import { sumBy } from './money';
import { groupMonthMovements } from './movementMarks';
import type { RecurringById } from './movementMarks';
import type { Movement } from './types';

/** Largo máximo del nombre de un grupo. */
export const PAY_GROUP_MAX = 60;

/**
 * Pagos que se pueden elegir para un grupo de la categoría: los sueltos (ni en una superhucha ni
 * en otro grupo) y, al editar, los del propio grupo. Respetan el orden de la lista.
 */
export function payGroupCandidates<M extends Movement>(
  movements: readonly M[],
  recurring: RecurringById,
  groupName: string | null = null,
): M[] {
  return groupMonthMovements(movements, recurring).flatMap((item) => {
    if (item.kind === 'movement') return [item.movement];
    if (item.kind === 'group' && groupName !== null && sameName(item.name, groupName)) {
      return item.movements;
    }
    return [];
  });
}

const sameName = (a: string, b: string) =>
  a.trim().toLocaleLowerCase('es') === b.trim().toLocaleLowerCase('es');

/**
 * Nombre propuesto al agrupar: los conceptos elegidos unidos con « + », sin repetir (sin
 * distinguir mayúsculas). Se recorta a `PAY_GROUP_MAX`.
 */
export function proposePayGroupName(concepts: readonly string[]): string {
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const c of concepts) {
    const concept = c.trim();
    const key = concept.toLocaleLowerCase('es');
    if (concept === '' || seen.has(key)) continue;
    seen.add(key);
    parts.push(concept);
  }
  return parts.join(' + ').slice(0, PAY_GROUP_MAX).trim();
}

/**
 * Error del nombre del grupo, o null si vale. `taken`: nombres de los otros grupos de la
 * categoría (con el mismo nombre se mezclarían).
 */
export function payGroupNameError(name: string, taken: readonly string[] = []): string | null {
  const trimmed = name.trim();
  if (trimmed === '') return 'Ponle un nombre al grupo.';
  if (trimmed.length > PAY_GROUP_MAX) return `Máximo ${PAY_GROUP_MAX} caracteres.`;
  if (taken.some((t) => sameName(t, trimmed))) {
    return 'Ya hay otro grupo con ese nombre en esta categoría.';
  }
  return null;
}

/**
 * Nombres de los grupos de pagos que se ven en la categoría, salvo `except` (el que se edita).
 */
export function payGroupNames<M extends Movement>(
  movements: readonly M[],
  recurring: RecurringById,
  except: string | null = null,
): string[] {
  return groupMonthMovements(movements, recurring).flatMap((item) =>
    item.kind === 'group' && (except === null || !sameName(item.name, except)) ? [item.name] : [],
  );
}

/** Error de la selección de pagos, o null si vale (hacen falta al menos dos). */
export function payGroupSelectionError(count: number): string | null {
  return count < 2 ? 'Elige al menos dos pagos.' : null;
}

/** Suma de los pagos elegidos (lo que mostrará la línea del grupo). */
export function payGroupTotal(movements: readonly Pick<Movement, 'amount'>[]): number {
  return sumBy(movements, (m) => m.amount);
}

/**
 * Cambios al guardar un grupo, a partir de los pagos que se podían elegir (`payGroupCandidates`):
 * los elegidos pasan al nombre (así también se renombra) y los demás que tuvieran algún grupo se
 * quedan sueltos (los que se desmarcan y restos de grupos de un solo pago).
 */
export function payGroupChanges(
  candidates: readonly Pick<Movement, 'id' | 'pay_group'>[],
  selectedIds: readonly string[],
): { set: string[]; clear: string[] } {
  const selected = new Set(selectedIds);
  return {
    set: candidates.filter((m) => selected.has(m.id)).map((m) => m.id),
    clear: candidates.filter((m) => !selected.has(m.id) && m.pay_group !== null).map((m) => m.id),
  };
}
