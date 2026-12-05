// Guardar un movimiento del Mes junto con su "pago por otra persona" (spec 07 §8).
import type { CoverInput } from '../domain';
import type { MovementInput, Repo } from './Repo';

/**
 * Guarda el movimiento y crea, cambia o quita su enlace. El orden importa porque el Repo valida
 * cada paso por separado: si la parte baja (o se quita el enlace), se cambia antes que el gasto;
 * si no, después. Al final se vuelve a aplicar el enlace para que el abono tome el concepto nuevo.
 * `saved`: el enlace que tenía al abrir el formulario (null si no tenía o es nuevo).
 */
export async function saveMovementWithCover(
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
