// Guardar un movimiento del Mes junto con su "pago por otra persona" (spec 07 §8 y §8.6).
import { coversTotal, isNewDebtCover, newCoverDebt } from '../domain';
import type { CoverInput, CoverTarget } from '../domain';
import type { MovementInput, Repo } from './Repo';

/**
 * Guarda el movimiento y deja su enlace con exactamente las personas de `next` (lista vacía =
 * sin enlace). Las personas nuevas ("+ Nueva persona…") se crean primero, cada una con su deuda;
 * si después algo falla, se borran todas las que se crearon.
 * `saved`: el enlace que tenía al abrir el formulario (vacío si no tenía o es nuevo).
 */
export async function saveMovementWithCover(
  repo: Repo,
  input: MovementInput,
  next: readonly CoverTarget[],
  saved: readonly CoverInput[],
): Promise<string> {
  const created: string[] = [];
  try {
    const covers: CoverInput[] = [];
    for (const target of next) {
      if (!isNewDebtCover(target)) {
        covers.push(target);
        continue;
      }
      const debtId = await repo.saveDebt(
        newCoverDebt(target.new_debt_name, await repo.listDebts()),
      );
      created.push(debtId);
      covers.push({ debt_id: debtId, amount: target.amount });
    }
    return await saveInOrder(repo, input, covers, saved);
  } catch (e) {
    for (const id of created) await repo.deleteDebt(id).catch(() => {});
    throw e;
  }
}

/**
 * El orden importa porque el Repo valida cada paso por separado: si la suma de las partes baja (o
 * se quita el enlace), se cambia antes que el gasto; si no, después. Al final se vuelve a aplicar
 * el enlace para que los abonos tomen el concepto nuevo.
 */
async function saveInOrder(
  repo: Repo,
  input: MovementInput,
  next: readonly CoverInput[],
  saved: readonly CoverInput[],
): Promise<string> {
  if (input.id && saved.length > 0 && coversTotal(next) <= coversTotal(saved)) {
    await repo.setMovementCovers(input.id, next);
  }
  const id = await repo.saveMovement(input);
  if (next.length > 0) await repo.setMovementCovers(id, next);
  return id;
}
