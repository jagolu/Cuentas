// Saldo de las huchas (spec 01 §7): lo que llevo ahorrado en cada hucha y en cada superhucha.
// Cada vuelta del contador empieza de cero.
import type { Debt } from './atrasos';
import { installmentNumber } from './installments';
import { eur, r2 } from './money';
import { ymAdd, ymToIndex } from './month';
import type { Movement, Recurring } from './types';

/**
 * Lo que se mira de un movimiento para el saldo. `extra_jar_id` (aportación extra, spec 07 §11)
 * puede faltar en datos sin esa columna: entonces no es aportación extra. Es lo que devuelve
 * `Repo.listJarMovements`, también para lo aportado en meses con los datos borrados (spec 08).
 */
export type JarBalanceMovement = Pick<
  Movement,
  'recurring_id' | 'amount' | 'status' | 'debt_payment_id'
> &
  Partial<Pick<Movement, 'extra_jar_id'>> & { ym: number };

/** Lo que se mira de la hucha. */
export type JarBalanceRecurring = Pick<
  Recurring,
  'id' | 'installments' | 'start_ym' | 'active' | 'deferred' | 'initial_balance'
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
export const isJarContribution = (m: JarBalanceMovement, uptoYm?: number): boolean =>
  (m.status === 'cobrado' || m.status === 'interno') &&
  m.debt_payment_id === null &&
  (uptoYm === undefined || m.ym <= uptoYm);

/**
 * Vueltas del contador de una hucha. `lap(ym)` es el número de vuelta de un mes (0 = la que
 * empieza en `start_ym`) e `initialLap`, la vuelta a la que pertenece el saldo inicial: la del mes
 * anterior a su primera cuota apuntada (`null` si aún no tiene ninguna).
 * Si ninguna cuota es anterior a `start_ym`, los meses de antes son de la primera vuelta: lo que
 * se aporta antes de empezar no se pierde al llegar la cuota 1.
 */
function jarLaps(
  r: JarBalanceRecurring,
  movements: readonly JarBalanceMovement[],
): { lap(ym: number): number; initialLap: number | null } {
  let first: number | null = null;
  for (const m of movements) {
    if (m.recurring_id === r.id && (first === null || m.ym < first)) first = m.ym;
  }
  const { start_ym: start, installments: n } = r;
  const lap = (ym: number): number => {
    if (!start || !n) return 0;
    const k = Math.floor((ymToIndex(ym) - ymToIndex(start)) / n);
    return first !== null && first < start ? k : Math.max(0, k);
  };
  return { lap, initialLap: first === null ? null : lap(ymAdd(first, -1)) };
}

/**
 * Meses que cuentan: `hasta` (los de la vuelta de `ym` hasta `ym` incluido) o `vuelta` (toda la
 * vuelta de `ym`, también las cuotas pagadas por adelantado).
 */
export type JarBalanceScope = 'hasta' | 'vuelta';

/** Saldo de una hucha en la vuelta de `ym`, y si el saldo inicial es de esa vuelta. */
function lapBalance(
  r: JarBalanceRecurring,
  movements: readonly JarBalanceMovement[],
  ym: number,
  scope: JarBalanceScope,
): { balance: number; initialCounts: boolean } {
  const { lap, initialLap } = jarLaps(r, movements);
  // La cuota cuenta en su hucha y la aportación extra en la suya (nunca dos veces en la misma).
  const own = movements.filter(
    (m) =>
      (m.recurring_id === r.id || m.extra_jar_id === r.id) &&
      isJarContribution(m, scope === 'hasta' ? ym : undefined) &&
      lap(m.ym) <= lap(ym),
  );
  // Una hucha inactiva no empieza más vueltas: se queda en la de su última aportación.
  const current = r.active
    ? lap(ym)
    : own.reduce((max, m) => Math.max(max, lap(m.ym)), initialLap ?? 0);
  const initialCounts = initialLap === null || current <= initialLap;
  const balance = own
    .filter((m) => lap(m.ym) === current)
    .reduce((sum, m) => r2(sum + m.amount), initialCounts ? r2(r.initial_balance) : 0);
  return { balance, initialCounts };
}

/** El saldo inicial es de la vuelta de `ym`; si no, ya no cuenta en el saldo. */
export const jarInitialCounts = (
  r: JarBalanceRecurring,
  movements: readonly JarBalanceMovement[],
  ym: number,
): boolean => lapBalance(r, movements, ym, 'vuelta').initialCounts;

/**
 * Saldos de las huchas que lo tienen, por id: las aportaciones de la vuelta de `ym`, más el saldo
 * inicial si es de esa vuelta. Las que no tienen saldo no salen en el mapa.
 */
export function jarBalances(
  recurring: readonly JarBalanceRecurring[],
  movements: readonly JarBalanceMovement[],
  debts: readonly JarDebt[],
  ym: number,
  scope: JarBalanceScope = 'hasta',
): Map<string, number> {
  return new Map(
    recurring
      .filter((r) => hasJarBalance(r, debts))
      .map((r) => [r.id, lapBalance(r, movements, ym, scope).balance]),
  );
}

/** Saldo de una hucha en la vuelta de `ym`; `null` si no tiene saldo. */
export function jarBalance(
  recurring: JarBalanceRecurring,
  movements: readonly JarBalanceMovement[],
  debts: readonly JarDebt[],
  ym: number,
  scope: JarBalanceScope = 'hasta',
): number | null {
  return jarBalances([recurring], movements, debts, ym, scope).get(recurring.id) ?? null;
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
