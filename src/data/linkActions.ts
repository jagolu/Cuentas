// Guardar un movimiento del Mes enlazado a un pago ya hecho (spec 07 §11): un abono de Atrasos o
// una aportación extra a una hucha. Va encima de `saveMovementWithCover` (los dos bloques se
// excluyen, así que como mucho uno de los dos enlaza algo).
import { linkMovementFields, releasedPaymentId } from '../domain';
import type { CoverInput, CoverTarget, PaymentLink } from '../domain';
import { saveMovementWithCover } from './coverActions';
import type { MovementInput, Repo } from './Repo';

/**
 * Guarda el movimiento con su enlace nuevo (`next`) y suelta el que tenía al abrir el formulario
 * (`saved`). El abono enlazado se sincroniza en el Repo (§5); el que se suelta vuelve a pendiente
 * con su importe actual.
 */
export async function saveMovementWithLinks(
  repo: Repo,
  input: MovementInput,
  cover: { next: readonly CoverTarget[]; saved: readonly CoverInput[] },
  link: { next: PaymentLink | null; saved: PaymentLink | null },
): Promise<string> {
  const id = await saveMovementWithCover(
    repo,
    { ...input, ...linkMovementFields(link.next, link.saved) },
    cover.next,
    cover.saved,
  );
  const released = releasedPaymentId(link.next, link.saved);
  if (released) {
    const payment = (await repo.listDebtPayments()).find((p) => p.id === released);
    if (payment && payment.status !== 'pendiente') {
      await repo.saveDebtPayment({ ...payment, status: 'pendiente' });
    }
  }
  return id;
}
