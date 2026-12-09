// Saldo de las huchas (spec 01 §7): lo que llevo ahorrado en cada hucha y en cada superhucha.
import type { Debt } from './atrasos';
import { installmentNumber } from './installments';
import { eur, r2 } from './money';
import type { Movement, Recurring } from './types';

/** Un movimiento con el `ym` de su mes (lo que devuelve `Repo.listJarMovements`). */
export type MovementWithYm = Movement & { ym: number };

/**
 * Lo que se mira de un movimiento para el saldo. `extra_jar_id` (aportación extra, spec 07 §11)
 * puede faltar en datos sin esa columna: entonces no es aportación extra.
 */
export type JarBalanceMovement = Pick<
  Movement,
  'recurring_id' | 'amount' | 'status' | 'debt_payment_id'
> &
  Partial<Pick<Movement, 'extra_jar_id'>> & { ym: number };

/** Lo que se mira de la hucha. */
export type JarBalanceRecurring = Pick<
  Recurring,
  'id' | 'installments' | 'deferred' | 'initial_balance'
>;

type JarDebt = Pick<Debt, 'recurring_id'>;

/**
 * Tiene saldo: es una hucha (con cuotas), no es un pago aplazado y no paga ninguna deuda.
 */
export function hasJarBalance(r: JarBalanceRecurring, debts: readonly JarDebt[]): boolean {
  return r.installments != null && !r.deferred && !debts.some((d) => d.recurring_id === r.id);
}

/**
 * Aportación: cuota de la hucha o aportación extra (`extra_jar_id`, spec 07 §11), pagada
 * (`cobrado` o `interno`) y sin abono enlazado.
 */
const isContribution = (m: JarBalanceMovement, uptoYm: number | undefined): boolean =>
  (m.status === 'cobrado' || m.status === 'interno') &&
  m.debt_payment_id === null &&
  (uptoYm === undefined || m.ym <= uptoYm);

/**
 * Saldos de las huchas que lo tienen, por id: saldo inicial + aportaciones (hasta `uptoYm`
 * incluido, si se indica). Las que no tienen saldo no salen en el mapa.
 */
export function jarBalances(
  recurring: readonly JarBalanceRecurring[],
  movements: readonly JarBalanceMovement[],
  debts: readonly JarDebt[],
  uptoYm?: number,
): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of recurring) {
    if (hasJarBalance(r, debts)) out.set(r.id, r2(r.initial_balance));
  }
  for (const m of movements) {
    if (!isContribution(m, uptoYm)) continue;
    // La cuota cuenta en su hucha y la aportación extra en la suya (nunca dos veces en la misma).
    for (const id of new Set([m.recurring_id, m.extra_jar_id ?? null])) {
      const current = id === null ? undefined : out.get(id);
      if (current !== undefined) out.set(id!, r2(current + m.amount));
    }
  }
  return out;
}

/** Saldo de una hucha (hasta `uptoYm` incluido, si se indica); `null` si no tiene saldo. */
export function jarBalance(
  recurring: JarBalanceRecurring,
  movements: readonly JarBalanceMovement[],
  debts: readonly JarDebt[],
  uptoYm?: number,
): number | null {
  return jarBalances([recurring], movements, debts, uptoYm).get(recurring.id) ?? null;
}

/**
 * Suma de los saldos de `ids` (las huchas de la línea de una superhucha, sin repetir), saltándose
 * las que no tienen saldo. `null` si ninguna lo tiene.
 */
export function sumJarBalances(
  ids: Iterable<string>,
  balances: ReadonlyMap<string, number>,
): number | null {
  let total: number | null = null;
  for (const id of new Set(ids)) {
    const b = balances.get(id);
    if (b !== undefined) total = r2((total ?? 0) + b);
  }
  return total;
}

/**
 * Saldo de una superhucha en un mes: suma de los saldos hasta `uptoYm` de las huchas que forman
 * su línea (`recurring`), saltándose las que no tienen saldo. `null` si ninguna lo tiene.
 */
export function jarGroupBalance(
  recurring: readonly JarBalanceRecurring[],
  movements: readonly JarBalanceMovement[],
  debts: readonly JarDebt[],
  uptoYm: number,
): number | null {
  return sumJarBalances(
    recurring.map((r) => r.id),
    jarBalances(recurring, movements, debts, uptoYm),
  );
}

/** "Llevas 54,00 €". */
export const jarBalanceText = (n: number): string => `Llevas ${eur(n)}`;

/**
 * Saldo con otro saldo inicial (formulario del recurrente, antes de guardar): cambia el saldo
 * inicial y se quedan las aportaciones.
 */
export const rebaseJarBalance = (balance: number, oldInitial: number, newInitial: number): number =>
  r2(r2(balance - oldInitial) + newInitial);

/**
 * Texto de la hucha en Ajustes › Recurrentes: "Llevas 54,00 € · 12/12", con el contador del mes
 * `ym` (el natural actual). Sin contador si la hucha está inactiva.
 */
export function jarSettingsText(
  r: Pick<Recurring, 'installments' | 'start_ym' | 'active'>,
  balance: number,
  ym: number,
): string {
  const k = r.active ? installmentNumber(ym, r.start_ym, r.installments) : null;
  return k ? `${jarBalanceText(balance)} · ${k}/${r.installments}` : jarBalanceText(balance);
}
