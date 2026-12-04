// Marcas visuales de los movimientos (spec 03): estado (punto), huchas (lila) y superhuchas.
import { sumBy } from './money';
import { ymFirstDay, ymFromDate, ymLabel } from './month';
import { defaultMovementDate, monthDateRange } from './movementForm';
import type { Movement, MovementStatus, Recurring } from './types';

/** Texto del punto de estado (también para lectores de pantalla). */
export const STATUS_LABEL: Record<MovementStatus, string> = {
  previsto: 'Previsto',
  cobrado: 'Cobrado',
  interno: 'Interno',
};

export type RecurringById = ReadonlyMap<string, Pick<Recurring, 'installments' | 'jar_group'>>;

/** Hucha o anualidad: lo generó un recurrente con cuotas. Se pinta en lila. */
export function isJarMovement(
  m: Pick<Movement, 'recurring_id'>,
  recurring: RecurringById,
): boolean {
  const r = m.recurring_id ? recurring.get(m.recurring_id) : undefined;
  return r?.installments != null;
}

/** Alias de la superhucha de un movimiento, o null si no es una hucha agrupada. */
export function jarGroupOf(
  m: Pick<Movement, 'recurring_id'>,
  recurring: RecurringById,
): string | null {
  const r = m.recurring_id ? recurring.get(m.recurring_id) : undefined;
  if (r?.installments == null) return null;
  return r.jar_group?.trim() || null;
}

/**
 * Estado de una superhucha a partir de sus huchas: previsto si queda alguna por cobrar;
 * interno si todas son internas; si no, cobrado.
 */
export function jarGroupStatus(movements: readonly Pick<Movement, 'status'>[]): MovementStatus {
  if (movements.some((m) => m.status === 'previsto')) return 'previsto';
  if (movements.length > 0 && movements.every((m) => m.status === 'interno')) return 'interno';
  return 'cobrado';
}

/** Estados a los que se puede pasar una superhucha al pagarla desde la raíz. */
export type JarPayStatus = Exclude<MovementStatus, 'previsto'>;

/**
 * Fecha propuesta al pagar una superhucha: hoy si cae dentro del mes; si no, la de su primera
 * hucha prevista (como en el formulario «Cobrado»).
 */
export function jarPayDate(
  movements: readonly Pick<Movement, 'date' | 'status'>[],
  ym: number,
  today: Date = new Date(),
): string {
  if (ymFromDate(today) === ym) return defaultMovementDate(ym, today);
  return movements.find((m) => m.status === 'previsto')?.date ?? ymFirstDay(ym);
}

/** Error de la fecha del pago, o null si vale (tiene que ser del mes). */
export function jarPayDateError(date: string, ym: number): string | null {
  const { min, max } = monthDateRange(ym);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < min || date > max) {
    return `La fecha debe ser de ${ymLabel(ym)}.`;
  }
  return null;
}

/**
 * Pagar una superhucha desde la raíz, en un único pago: sus huchas previstas pasan a `status`
 * con la fecha `date`, sin cambiar los importes. Las que ya estaban pagadas no se tocan.
 */
export function payJarGroup<M extends Movement>(
  movements: readonly M[],
  status: JarPayStatus,
  date: string,
): M[] {
  return movements.filter((m) => m.status === 'previsto').map((m) => ({ ...m, status, date }));
}

export type MovementItem<M extends Movement = Movement> =
  | { kind: 'movement'; movement: M }
  | {
      kind: 'jar';
      /** Alias de la superhucha. */
      name: string;
      movements: M[];
      total: number;
      status: MovementStatus;
    };

/**
 * Lista de movimientos de una categoría con las huchas de una misma superhucha juntas en una
 * sola línea, que ocupa el sitio de la primera. Si una superhucha tiene una sola hucha en la
 * categoría, se agrupa igual: el alias es lo que se quiere ver.
 */
export function groupMovements<M extends Movement>(
  movements: readonly M[],
  recurring: RecurringById,
): MovementItem<M>[] {
  const items: MovementItem<M>[] = [];
  const groups = new Map<string, M[]>();
  for (const m of movements) {
    const name = jarGroupOf(m, recurring);
    if (name === null) {
      items.push({ kind: 'movement', movement: m });
      continue;
    }
    const key = name.toLocaleLowerCase('es');
    const members = groups.get(key);
    if (members) {
      members.push(m);
    } else {
      const list = [m];
      groups.set(key, list);
      items.push({ kind: 'jar', name, movements: list, total: 0, status: 'cobrado' });
    }
  }
  return items.map((item) =>
    item.kind === 'jar'
      ? {
          ...item,
          total: sumBy(item.movements, (m) => m.amount),
          status: jarGroupStatus(item.movements),
        }
      : item,
  );
}
