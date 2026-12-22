// Arrastrar un previsto al próximo mes (spec 03): el pago o ingreso que no ha llegado este mes pasa
// al siguiente, si ya está abierto, en su misma categoría o en «Ajustes».
import { ymAdd, ymFirstDay } from './month';
import type { Category, Month, Movement } from './types';

/** Lo que se añade al final del concepto de un movimiento arrastrado. */
export const CARRIED_SUFFIX = 'Mes pasado';
const FALLBACK_CATEGORY = 'Ajustes';

const nameKey = (s: string): string => s.trim().toLocaleLowerCase('es');

/** "Netflix" → "Netflix Mes pasado". Si ya lo lleva (se arrastró antes), no se repite. */
export function carriedConcept(concept: string): string {
  const text = concept.trim();
  return nameKey(text).endsWith(nameKey(CARRIED_SUFFIX)) ? text : `${text} ${CARRIED_SUFFIX}`;
}

/** El mes al que se puede arrastrar: el siguiente a `ym`, si existe y no está cerrado. */
export function carryTargetMonth<M extends Pick<Month, 'ym' | 'closed'>>(
  ym: number,
  next: M | null,
): M | null {
  return next && !next.closed && next.ym === ymAdd(ym, 1) ? next : null;
}

/**
 * Categoría de destino: la misma; si no existe en el próximo mes (es solo de este mes, o está
 * inactiva y sin datos), la que se llame igual; si no, «Ajustes». null si tampoco hay «Ajustes».
 * `targetCategories`: las que se ven en el mes de destino.
 */
export function carryCategory<C extends Pick<Category, 'id' | 'name'>>(
  category: Pick<Category, 'id' | 'name'>,
  targetCategories: readonly C[],
): C | null {
  const byName = (name: string) => targetCategories.find((c) => nameKey(c.name) === nameKey(name));
  return (
    targetCategories.find((c) => c.id === category.id) ??
    byName(category.name) ??
    byName(FALLBACK_CATEGORY) ??
    null
  );
}

export type CarryFields = Pick<Movement, 'month_id' | 'category_id' | 'date' | 'concept'>;
export type CarryResult = { ok: true; value: CarryFields } | { ok: false; error: string };

/** Lo que cambia en el movimiento al arrastrarlo. Importe, estado y enlaces se conservan. */
export function planCarry(
  movement: Pick<Movement, 'status' | 'concept'>,
  category: Pick<Category, 'id' | 'name'>,
  target: Pick<Month, 'id' | 'ym'>,
  targetCategories: readonly Pick<Category, 'id' | 'name'>[],
): CarryResult {
  if (movement.status !== 'previsto') {
    return { ok: false, error: 'Solo se puede arrastrar un previsto.' };
  }
  const destination = carryCategory(category, targetCategories);
  if (!destination) {
    return {
      ok: false,
      error: `En el próximo mes no existe «${category.name}» ni «${FALLBACK_CATEGORY}».`,
    };
  }
  return {
    ok: true,
    value: {
      month_id: target.id,
      category_id: destination.id,
      date: ymFirstDay(target.ym),
      concept: carriedConcept(movement.concept),
    },
  };
}
