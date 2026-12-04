// "Se ofrece replanificar" (spec 07 §5): tras guardar un movimiento enlazado a un abono que se
// pagó de menos, se abre el modal Replanificar. Va a nivel de la app para sobrevivir al cierre
// del formulario que guardó el movimiento.
import { createContext, useCallback, useContext, useState } from 'react';
import type { ReactNode } from 'react';
import { useRepo } from '../../data/RepoContext';
import type { Debt, DebtPayment } from '../../domain';
import { debtSyncFor } from '../../domain';
import { ReplanModal } from './ReplanModal';

/** Revisa un movimiento recién guardado y, si toca, abre Replanificar. */
type OfferReplan = (movementId: string) => Promise<void>;

const ReplanContext = createContext<OfferReplan>(async () => {});

interface Pending {
  debt: Debt;
  payment: DebtPayment;
  payments: DebtPayment[];
  paid: number;
}

export function ReplanProvider({ children }: { children: ReactNode }) {
  const repo = useRepo();
  const [pending, setPending] = useState<Pending | null>(null);

  const offer = useCallback<OfferReplan>(
    async (movementId) => {
      const movement = await repo.getMovement(movementId);
      if (!movement?.debt_payment_id) return;
      const [payments, debts] = await Promise.all([repo.listDebtPayments(), repo.listDebts()]);
      const payment = payments.find((p) => p.id === movement.debt_payment_id);
      const debt = payment && debts.find((d) => d.id === payment.debt_id);
      const sync = debtSyncFor(movement, payment, debt);
      if (sync.kind === 'short' && payment && debt) {
        setPending({ debt, payment, payments, paid: sync.paid });
      }
    },
    [repo],
  );

  return (
    <ReplanContext.Provider value={offer}>
      {children}
      {pending && <ReplanModal {...pending} onDone={() => setPending(null)} />}
    </ReplanContext.Provider>
  );
}

export const useOfferReplan = (): OfferReplan => useContext(ReplanContext);
