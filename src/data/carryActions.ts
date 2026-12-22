// Arrastrar un previsto al próximo mes (spec 03). Va encima de `Repo.saveMovement`: el movimiento
// cambia de mes en una sola escritura, así que nunca está en los dos ni en ninguno.
import {
  carryTargetMonth,
  coversLockError,
  coversOf,
  planCarry,
  savedCoversOf,
  ymAdd,
} from '../domain';
import type { Category, Month, Movement } from '../domain';
import type { Repo } from './Repo';

/** Mes al que se puede arrastrar desde `ym` y las categorías que se ven en él. */
export interface CarryTarget {
  month: Month;
  categories: Category[];
}

/** null si el próximo mes no está abierto (no existe o está cerrado). */
export async function loadCarryTarget(repo: Repo, ym: number): Promise<CarryTarget | null> {
  const month = carryTargetMonth(ym, await repo.getMonth(ymAdd(ym, 1)));
  return month && { month, categories: (await repo.monthData(month)).categories };
}

/**
 * Pasa el previsto `movementId` de `month` al mes siguiente. Conserva importe, estado, recurrente y
 * enlace con su abono. Si es un gasto pagado por otra persona, sus partes van con él (y sus
 * abonos cambian de mes); falla si alguna ya está pagada (spec 07 §8.8).
 */
export async function carryMovement(repo: Repo, month: Month, movementId: string): Promise<void> {
  if (month.closed) throw new Error('El mes está cerrado.');
  const [target, { movements, categories }] = await Promise.all([
    loadCarryTarget(repo, month.ym),
    repo.monthData(month),
  ]);
  if (!target) throw new Error('El próximo mes no está abierto.');
  const movement: Movement | undefined = movements.find((m) => m.id === movementId);
  const category = categories.find((c) => c.id === movement?.category_id);
  if (!movement || !category) throw new Error('El movimiento ya no está en este mes.');
  const plan = planCarry(movement, category, target.month, target.categories);
  if (!plan.ok) throw new Error(plan.error);

  const covers = coversOf(movements, movement.id);
  const [payments, debts] =
    covers.length > 0 ? await Promise.all([repo.listDebtPayments(), repo.listDebts()]) : [[], []];
  const lock = coversLockError(covers, payments, debts, null);
  if (lock) throw new Error(lock);

  await repo.saveMovement({
    id: movement.id,
    amount: movement.amount,
    status: movement.status,
    recurring_id: movement.recurring_id,
    ...plan.value,
  });
  // Mismas partes: solo pone al día el mes y el concepto de sus abonos.
  const saved = savedCoversOf(movements, payments, movement.id);
  if (saved.length > 0) await repo.setMovementCovers(movement.id, saved);
}
