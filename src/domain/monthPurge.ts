// Borrar los datos de un mes cerrado (spec 08): qué se borra, qué se conserva y qué resumen queda.
import { clearedKey } from './bank';
import { isJarContribution } from './jarBalance';
import type { JarBalanceMovement } from './jarBalance';
import { r2 } from './money';
import { ymFromDate, ymLabel } from './month';
import { summaryTone } from './summaryView';
import type { Category, Month, MonthSnapshot, Movement, Summary } from './types';

/** Cerrado, ya terminado (hoy es posterior a su último día) y con sus datos sin borrar. */
export const canPurgeMonth = (
  month: Pick<Month, 'ym' | 'closed' | 'snapshot'>,
  today: Date = new Date(),
): boolean => month.closed && !month.snapshot && ymFromDate(today) > month.ym;

/** Por qué no se pueden borrar los datos del mes; null si se puede. */
export function purgeError(
  month: Pick<Month, 'ym' | 'closed' | 'snapshot'>,
  movements: readonly Pick<Movement, 'status'>[],
  today: Date = new Date(),
): string | null {
  const label = ymLabel(month.ym);
  if (month.snapshot) return `Los datos de ${label} ya están borrados.`;
  if (!month.closed) return `Cierra ${label} antes de borrar sus datos.`;
  if (!canPurgeMonth(month, today)) return `Todavía no ha terminado ${label}.`;
  const pending = movements.filter((m) => m.status === 'previsto').length;
  if (pending === 0) return null;
  return `En ${label} ${pending === 1 ? 'queda 1 previsto' : `quedan ${pending} previstos`} sin cobrar. Reabre el mes y cóbralos, arrástralos o bórralos antes.`;
}

/**
 * Movimientos del mes que se conservan: los de Atrasos (con abono, compensaciones, los gastos que
 * cubren y los ajustes de un ingreso conservado) y los de Banco (el marcador y lo cobrado desde
 * entonces).
 */
function keptMovementIds(
  movements: readonly Movement[],
  checkpoint: Pick<Movement, 'id' | 'cleared_at' | 'created_at'> | null,
): Set<string> {
  // Se compara en ms y con ≥: si hay duda, el movimiento se conserva.
  const since = checkpoint ? Date.parse(clearedKey(checkpoint)) : Infinity;
  const kept = new Set<string>();
  for (const m of movements) {
    const inBank =
      m.id === checkpoint?.id || (m.status === 'cobrado' && Date.parse(clearedKey(m)) >= since);
    if (m.debt_payment_id || m.covers_movement_id || inBank) kept.add(m.id);
    if (m.covers_movement_id) kept.add(m.covers_movement_id);
  }
  // Un ajuste J y su ingreso I van juntos.
  for (const m of movements) {
    if (!m.offsets_movement_id) continue;
    if (kept.has(m.id)) kept.add(m.offsets_movement_id);
    else if (kept.has(m.offsets_movement_id)) kept.add(m.id);
  }
  return kept;
}

export interface PurgeInput {
  month: Pick<Month, 'ym'>;
  /** Todos los movimientos del mes. */
  movements: readonly Movement[];
  summary: Summary<Category>;
  savingsDefault: number;
  /** El marcador del banco, de cualquier mes. */
  checkpoint: Pick<Movement, 'id' | 'cleared_at' | 'created_at'> | null;
}

export interface PurgePlan {
  snapshot: MonthSnapshot;
  deletedMovementIds: string[];
}

/** Resumen que queda y movimientos que se borran. Antes hay que comprobar `purgeError`. */
export function planPurge(input: PurgeInput): PurgePlan {
  const { month, movements, summary, savingsDefault, checkpoint } = input;
  const kept = keptMovementIds(movements, checkpoint);
  const deleted = movements.filter((m) => !kept.has(m.id));

  // Solo lo borrado: lo conservado sigue contando en el saldo por sí mismo.
  const jars = new Map<string, number>();
  for (const m of deleted) {
    if (!isJarContribution({ ...m, ym: month.ym })) continue;
    for (const id of new Set([m.recurring_id, m.extra_jar_id])) {
      if (id) jars.set(id, r2((jars.get(id) ?? 0) + m.amount));
    }
  }

  return {
    snapshot: {
      version: 1,
      savings: summary.savings,
      expected: { ...summary.expected },
      real: { ...summary.real },
      pct: { ...summary.pct },
      tones: summaryTone(summary, savingsDefault),
      categories: summary.rows
        .filter((c) => c.spent !== 0)
        .map((c) => ({ category_id: c.id, name: c.name, grp: c.grp, spent: c.spent })),
      jars: [...jars].map(([recurring_id, amount]) => ({ recurring_id, amount })),
    },
    deletedMovementIds: deleted.map((m) => m.id),
  };
}

/** Lo aportado a las huchas en los meses con los datos borrados, para `jarBalances`. */
export const snapshotJarMovements = (
  months: readonly Pick<Month, 'ym' | 'snapshot'>[],
): JarBalanceMovement[] =>
  months.flatMap((month) =>
    (month.snapshot?.jars ?? []).map((j) => ({
      recurring_id: j.recurring_id,
      extra_jar_id: null,
      amount: j.amount,
      status: 'interno' as const,
      debt_payment_id: null,
      ym: month.ym,
    })),
  );

/**
 * Pagar una deuda con una hucha (spec 07 §9.1) desde un mes con los datos borrados: sus cuotas ya
 * no están para enlazarlas. null si se puede.
 */
export function purgedJarStartError(
  months: readonly Pick<Month, 'ym' | 'snapshot'>[],
  firstYm: number,
): string | null {
  const last = Math.max(0, ...months.filter((m) => m.snapshot).map((m) => m.ym));
  return last >= firstYm
    ? `Los datos de ${ymLabel(last)} están borrados: elige una primera cuota posterior.`
    : null;
}
