// Presentación de una categoría en la pantalla Mes (spec 03): barra, texto pequeño y movimientos.
import { eur } from './money';
import type { CategoryCalc } from './types';

export type BarTone = 'ok' | 'covered' | 'extra';

export interface CategoryBar {
  /** Fracción (0–1) de la barra gastada, en sólido. */
  spent: number;
  /** Fracción (0–1) aún prevista sin gastar, rayada en naranja. */
  remaining: number;
  /** `extra`: barra en rojo. `covered`: se pasa, pero lo cubre la bolsa. */
  tone: BarTone;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

type BarInput = Pick<
  CategoryCalc,
  'original' | 'prevision' | 'spent' | 'remaining' | 'extra' | 'covered' | 'total'
>;

/** La barra llena equivale al mayor de: presupuesto original, previsión o total. */
export function categoryBar(r: BarInput): CategoryBar {
  const tone: BarTone = r.extra > 0 ? 'extra' : r.covered > 0 ? 'covered' : 'ok';
  const full = Math.max(r.original, r.prevision, r.total, r.spent);
  if (full <= 0) return { spent: 0, remaining: 0, tone };
  const spent = clamp01(r.spent / full);
  const remaining = Math.min(1 - spent, clamp01(r.remaining / full));
  return { spent, remaining, tone };
}

export type CategoryNote =
  | { kind: 'normal'; spent: number; remaining: number }
  | { kind: 'extra'; spent: number; extra: number }
  | { kind: 'covered'; spent: number; covered: number };

/** Texto pequeño bajo la barra: EXTRA tiene prioridad sobre "lo cubre la bolsa". */
export function categoryNote(
  r: Pick<CategoryCalc, 'spent' | 'remaining' | 'extra' | 'covered'>,
): CategoryNote {
  if (r.extra > 0) return { kind: 'extra', spent: r.spent, extra: r.extra };
  if (r.covered > 0) return { kind: 'covered', spent: r.spent, covered: r.covered };
  return { kind: 'normal', spent: r.spent, remaining: r.remaining };
}

/** Importe de un movimiento: los negativos (ingresos o devoluciones) con "+": "+8,00 €". */
export const movementAmountText = (amount: number): string =>
  amount < 0 ? `+${eur(-amount)}` : eur(amount);

/** "2026-12-03" → "03/12". */
export const dayMonth = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
