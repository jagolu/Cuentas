// Pago por otra persona (spec 07 §8): un gasto G que es, en todo o en parte, de alguien que me
// debe. La parte X se anula con una compensación K (ingreso interno de −X en la misma categoría)
// y se suma a la deuda con un abono A de −X ya pagado. G y K van juntos en un grupo de pagos.
import type { Debt } from './atrasos';
import { eur, parseAmount, r2 } from './money';
import { isJarMovement } from './movementMarks';
import type { RecurringById } from './movementMarks';
import { PAY_GROUP_MAX } from './payGroups';
import type { Movement } from './types';

/** Lo que se enlaza: a qué deuda y qué parte del gasto (X > 0). */
export interface CoverInput {
  debt_id: string;
  amount: number;
}

/** Concepto de la compensación K: "Carlos (su parte)". */
export const coverConcept = (debt: Pick<Debt, 'name'>): string => `${debt.name.trim()} (su parte)`;

/** La compensación de un gasto, si la tiene. */
export function coverOf<M extends Pick<Movement, 'covers_movement_id'>>(
  movements: readonly M[],
  movementId: string,
): M | undefined {
  return movements.find((m) => m.covers_movement_id === movementId);
}

/** La parte de la otra persona (X, positiva) según su compensación. */
export const coverShare = (cover: Pick<Movement, 'amount'>): number => r2(-cover.amount) + 0;

/** Deudas a las que se puede enlazar un gasto: las `me_deben`, primero abiertas y luego saldadas. */
export function coverDebtOptions<D extends Pick<Debt, 'direction' | 'closed'>>(
  debts: readonly D[],
): { open: D[]; closed: D[] } {
  const owed = debts.filter((d) => d.direction === 'me_deben');
  return { open: owed.filter((d) => !d.closed), closed: owed.filter((d) => d.closed) };
}

/**
 * Si un movimiento se puede pagar por otra persona: no es una cuota de hucha, ni el movimiento de
 * un abono, ni una compensación. El signo (tiene que ser un gasto) se comprueba aparte.
 */
export function canCover(
  m: Pick<Movement, 'recurring_id' | 'debt_payment_id' | 'covers_movement_id'>,
  recurring: RecurringById,
): boolean {
  return (
    !isJarMovement(m, recurring) && m.debt_payment_id === null && m.covers_movement_id === null
  );
}

/**
 * Error de "Su parte" en el formulario, o null si vale. `savedShare`: la parte que ya estaba
 * guardada; si no cambia y es el gasto el que ha bajado, el mensaje lo dice así.
 */
export function coverShareError(
  expense: number,
  share: number,
  savedShare: number | null = null,
): string | null {
  if (!Number.isFinite(share) || r2(share) <= 0) return 'La parte tiene que ser mayor que 0.';
  if (r2(share) > r2(expense)) {
    return savedShare !== null && r2(share) === r2(savedShare)
      ? coverAmountError(expense, share)
      : `No puede ser mayor que el gasto (${eur(expense)}).`;
  }
  return null;
}

/** Error al guardar un gasto ya enlazado con otro importe, o null si vale (§8.3). */
export function coverAmountError(amount: number, share: number): string | null {
  if (r2(amount) <= 0) {
    return 'Un ingreso no se puede pagar por otra persona; quita antes el enlace.';
  }
  if (r2(amount) < r2(share)) return `Su parte (${eur(share)}) es mayor que el gasto.`;
  return null;
}

/** Error al enlazar un gasto a una deuda, o null si vale. Lo comprueba el Repo antes de escribir. */
export function coverError(
  movement: Pick<Movement, 'amount' | 'recurring_id' | 'debt_payment_id' | 'covers_movement_id'>,
  debt: Pick<Debt, 'direction'> | undefined,
  share: number,
  recurring: RecurringById,
): string | null {
  if (!debt) return 'Elige quién te lo debe.';
  if (debt.direction !== 'me_deben') return 'Solo se puede enlazar a alguien que te debe.';
  if (!canCover(movement, recurring)) {
    return 'Este movimiento no se puede pagar por otra persona.';
  }
  if (r2(movement.amount) <= 0) return 'Solo un gasto se puede pagar por otra persona.';
  return coverShareError(movement.amount, share);
}

const sameName = (a: string, b: string) =>
  a.trim().toLocaleLowerCase('es') === b.trim().toLocaleLowerCase('es');

/**
 * Nombre del grupo de G y K: "Cena · Carlos", recortado a `PAY_GROUP_MAX`. Si ya hay un grupo con
 * ese nombre en la categoría (`taken`), se añade " (2)", " (3)"…
 */
export function coverGroupName(
  concept: string,
  debt: Pick<Debt, 'name'>,
  taken: readonly string[] = [],
): string {
  const base = `${concept.trim()} · ${debt.name.trim()}`;
  const fit = (suffix: string) => `${base.slice(0, PAY_GROUP_MAX - suffix.length).trim()}${suffix}`;
  for (let n = 1; ; n++) {
    const name = fit(n === 1 ? '' : ` (${n})`);
    if (!taken.some((t) => sameName(t, name))) return name;
  }
}

/**
 * Grupo con el que se queda G al quitar el enlace: el suyo si en la categoría quedan otros pagos
 * con ese grupo (aparte de G y su compensación); si no, ninguno.
 */
export function groupAfterUncover(
  movements: readonly Pick<Movement, 'id' | 'category_id' | 'month_id' | 'pay_group'>[],
  expense: Pick<Movement, 'id' | 'category_id' | 'month_id' | 'pay_group'>,
  coverId: string,
): string | null {
  const group = expense.pay_group?.trim();
  if (!group) return null;
  const others = movements.some(
    (m) =>
      m.id !== expense.id &&
      m.id !== coverId &&
      m.month_id === expense.month_id &&
      m.category_id === expense.category_id &&
      sameName(m.pay_group ?? '', group),
  );
  return others ? expense.pay_group : null;
}

/** Lo que hay en el bloque "Lo pagué por otra persona" del formulario de movimiento. */
export interface CoverFormValues {
  on: boolean;
  debtId: string;
  /** "Su parte", texto tal cual. */
  share: string;
}

export type CoverFormResult =
  { ok: true; value: CoverInput | null } | { ok: false; errors: { debt?: string; share?: string } };

/**
 * Valida el bloque. `amount`: el importe del movimiento ya con signo (NaN si no es válido).
 * `savedShare`: la parte guardada, si el gasto ya estaba enlazado.
 */
export function parseCoverForm(
  v: CoverFormValues,
  amount: number,
  savedShare: number | null = null,
): CoverFormResult {
  if (!v.on) return { ok: true, value: null };
  const errors: { debt?: string; share?: string } = {};
  if (!v.debtId) errors.debt = 'Elige quién te lo debe.';
  const share = parseAmount(v.share);
  if (Number.isFinite(amount) && r2(amount) <= 0) {
    errors.share = coverAmountError(amount, share) ?? undefined;
  } else {
    const error = Number.isFinite(amount)
      ? coverShareError(amount, share, savedShare)
      : Number.isFinite(share) && r2(share) > 0
        ? null
        : 'La parte tiene que ser mayor que 0.';
    if (error) errors.share = error;
  }
  if (errors.debt || errors.share) return { ok: false, errors };
  return { ok: true, value: { debt_id: v.debtId, amount: r2(share) } };
}
