// Cuadrar con el banco (spec 04): previstos pendientes por mes y mini formulario "Cobrado".
import { amountText, parseAmount, r2, sumBy } from './money';
import { chargedDate, movementDateError } from './movementForm';
import type { Month, Movement, MovementStatus } from './types';

export interface PendingGroup {
  month: Month;
  /** En el orden recibido (por fecha y `created_at`). */
  movements: Movement[];
  total: number;
}

export interface PendingByMonth {
  groups: PendingGroup[];
  count: number;
  total: number;
}

/**
 * Agrupa los previstos por mes, conservando el orden de `listPending` (por mes y fecha).
 * Los que apuntan a un mes que no está en `months` se descartan.
 */
export function groupPendingByMonth(
  pending: readonly Movement[],
  months: readonly Month[],
): PendingByMonth {
  const monthById = new Map(months.map((m) => [m.id, m]));
  const groups: PendingGroup[] = [];
  const byMonth = new Map<string, PendingGroup>();
  for (const m of pending) {
    const month = monthById.get(m.month_id);
    if (!month) continue;
    let group = byMonth.get(month.id);
    if (!group) {
      group = { month, movements: [], total: 0 };
      byMonth.set(month.id, group);
      groups.push(group);
    }
    group.movements.push(m);
  }
  for (const g of groups) g.total = sumBy(g.movements, (m) => m.amount);
  return {
    groups,
    count: sumBy(groups, (g) => g.movements.length),
    total: sumBy(groups, (g) => g.total),
  };
}

/** Lo que hay en los campos del mini formulario "Cobrado" (texto tal cual). */
export interface ChargeFormValues {
  amount: string;
  date: string;
}

export type ChargeFormResult =
  | { ok: true; value: { amount: number; date: string } }
  | { ok: false; errors: Partial<Record<keyof ChargeFormValues, string>> };

/**
 * Valores iniciales: el importe previsto (con su signo) y la fecha de `chargedDate` (hoy, o la
 * del previsto si su mes ya ha pasado).
 */
export function chargeFormFor(m: Movement, ym: number, today: Date = new Date()): ChargeFormValues {
  return {
    amount: amountText(m.amount),
    date: chargedDate(m.date, ym, today),
  };
}

export type PlannedAmountResult = { ok: true; value: number } | { ok: false; error: string };

/**
 * Cambiar el importe de un previsto sin cobrarlo (pantalla Banco). El importe lleva su signo
 * (negativo = ingreso). `changed` es falso si queda igual que estaba.
 */
export function parsePlannedAmount(
  text: string,
  current: number,
): PlannedAmountResult & { changed: boolean } {
  const n = parseAmount(text);
  if (!Number.isFinite(n)) return { ok: false, error: 'Escribe un importe.', changed: false };
  if (r2(n) === 0) return { ok: false, error: 'El importe no puede ser 0.', changed: false };
  return { ok: true, value: r2(n), changed: r2(n) !== r2(current) };
}

/** Valida el mini formulario. El importe lleva su signo (negativo = ingreso). */
export function parseChargeForm(
  v: ChargeFormValues,
  ym: number,
  savedDate?: string,
  today: Date = new Date(),
): ChargeFormResult {
  const errors: Partial<Record<keyof ChargeFormValues, string>> = {};
  const n = parseAmount(v.amount);
  if (!Number.isFinite(n)) errors.amount = 'Escribe un importe.';
  else if (r2(n) === 0) errors.amount = 'El importe no puede ser 0.';

  const dateError = movementDateError(v.date, ym, savedDate, today);
  if (dateError) errors.date = dateError;

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { amount: r2(n), date: v.date } };
}

/**
 * `cleared_at` de un movimiento al guardarlo (como el trigger de la migración 0017): si no está
 * cobrado, null; si ya lo estaba, conserva el suyo; si pasa a cobrado ahora, `now()` (al crearlo
 * ya cobrado, su `created_at`).
 */
export function clearedAt(
  status: MovementStatus,
  existing: Pick<Movement, 'status' | 'cleared_at'> | undefined,
  now: () => string,
): string | null {
  if (status !== 'cobrado') return null;
  if (existing?.status === 'cobrado' && existing.cleared_at) return existing.cleared_at;
  return now();
}

/** Momento de cobro con el que se ordena y se compara con el marcador; sin él, `created_at`. */
export function clearedKey(m: Pick<Movement, 'cleared_at' | 'created_at'>): string {
  return m.cleared_at ?? m.created_at;
}

/**
 * Relleno de la migración 0017 para los cobrados que ya existían, cuyo momento de cobro no se
 * guardó: el más tardío entre `created_at` y el inicio del día de su fecha (UTC). Un previsto creado
 * el día 1 y cobrado el 10 queda el día 10.
 */
export function backfillClearedAt(createdAt: string, date: string): string {
  const startOfDay = `${date}T00:00:00.000Z`;
  return Date.parse(startOfDay) > Date.parse(createdAt) ? startOfDay : createdAt;
}
