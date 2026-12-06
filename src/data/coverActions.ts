// Guardar un movimiento del Mes junto con su "pago por otra persona" (spec 07 §8).
import { isNewDebtCover, newCoverDebt } from '../domain';
import type { CoverInput, CoverTarget } from '../domain';
import type { MovementInput, Repo } from './Repo';

/**
 * Guarda el movimiento y crea, cambia o quita su enlace. Si el enlace es con una persona nueva
 * ("+ Nueva persona…"), primero se crea su deuda; si después algo falla, se borra.
 * `saved`: el enlace que tenía al abrir el formulario (null si no tenía o es nuevo).
 */
export async function saveMovementWithCover(
  repo: Repo,
  input: MovementInput,
  next: CoverTarget | null,
  saved: CoverInput | null,
): Promise<string> {
  if (next === null || !isNewDebtCover(next)) return saveInOrder(repo, input, next, saved);
  const debtId = await repo.saveDebt(newCoverDebt(next.new_debt_name, await repo.listDebts()));
  try {
    return await saveInOrder(repo, input, { debt_id: debtId, amount: next.amount }, saved);
  } catch (e) {
    await repo.deleteDebt(debtId).catch(() => {});
    throw e;
  }
}

/**
 * El orden importa porque el Repo valida cada paso por separado: si la parte baja (o se quita el
 * enlace), se cambia antes que el gasto; si no, después. Al final se vuelve a aplicar el enlace
 * para que el abono tome el concepto nuevo.
 */
async function saveInOrder(
  repo: Repo,
  input: MovementInput,
  next: CoverInput | null,
  saved: CoverInput | null,
): Promise<string> {
  if (input.id && saved && (next === null || next.amount <= saved.amount)) {
    await repo.setMovementCover(input.id, next);
  }
  const id = await repo.saveMovement(input);
  if (next !== null) await repo.setMovementCover(id, next);
  return id;
}
