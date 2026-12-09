// Formulario de movimiento (spec 03): valores por defecto, validación y conceptos sugeridos.
import { amountText, parseAmount, r2 } from './money';
import { ymFirstDay, ymFromDate, ymLabel } from './month';
import type { Movement, MovementStatus } from './types';

export type MovementKind = 'gasto' | 'ingreso';

/** Lo que hay en los campos del formulario (texto tal cual). */
export interface MovementFormValues {
  amount: string;
  kind: MovementKind;
  concept: string;
  category_id: string;
  date: string;
  status: MovementStatus;
}

export type MovementFields = Pick<
  Movement,
  'amount' | 'concept' | 'category_id' | 'date' | 'status'
>;

export type MovementFormResult =
  | { ok: true; value: MovementFields }
  | { ok: false; errors: Partial<Record<keyof MovementFormValues, string>> };

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Fecha por defecto: hoy si cae dentro del mes; si no, el día 1. */
export function defaultMovementDate(ym: number, today: Date = new Date()): string {
  return ymFromDate(today) === ym ? iso(today) : ymFirstDay(ym);
}

/**
 * Fecha de un previsto que pasa a cobrado: hoy, si hoy cae en el mismo mes que su fecha (un
 * movimiento siempre tiene la fecha dentro de su mes); si no, se queda la que tenía.
 */
export function chargedDate(date: string, today: Date = new Date()): string {
  const now = iso(today);
  return date.slice(0, 7) === now.slice(0, 7) ? now : date;
}

/** Fecha tras cambiar el estado en el formulario: solo cambia al pasar de previsto a cobrado. */
export function dateForStatusChange(
  from: MovementStatus,
  to: MovementStatus,
  date: string,
  today: Date = new Date(),
): string {
  return from === 'previsto' && to === 'cobrado' ? chargedDate(date, today) : date;
}

/** Primer y último día del mes en ISO, para el campo de fecha. */
export function monthDateRange(ym: number): { min: string; max: string } {
  const last = new Date(Math.floor(ym / 100), ym % 100, 0); // día 0 del mes siguiente
  return { min: ymFirstDay(ym), max: iso(last) };
}

export const emptyMovementForm = (category_id: string, date: string): MovementFormValues => ({
  amount: '',
  kind: 'gasto',
  concept: '',
  category_id,
  date,
  status: 'cobrado',
});

/** Un movimiento existente en los campos del formulario: el signo va al interruptor. */
export function movementToForm(m: MovementFields): MovementFormValues {
  return {
    amount: amountText(Math.abs(m.amount)),
    kind: m.amount < 0 ? 'ingreso' : 'gasto',
    concept: m.concept,
    category_id: m.category_id,
    date: m.date,
    status: m.status,
  };
}

const isNegativeText = (s: string): boolean => s.trim().startsWith('-');

/**
 * Al escribir el importe, el signo mueve el interruptor: pasar a negativo activa "Ingreso"
 * y volver a un número positivo activa "Gasto". Si el signo no cambia, se respeta lo elegido
 * (p. ej. elegir "Ingreso" y escribir "8").
 */
export function kindForAmountChange(
  prevText: string,
  nextText: string,
  kind: MovementKind,
): MovementKind {
  const wasNegative = isNegativeText(prevText);
  if (!wasNegative && isNegativeText(nextText)) return 'ingreso';
  if (wasNegative && !isNegativeText(nextText) && parseAmount(nextText) > 0) return 'gasto';
  return kind;
}

/**
 * Al tocar el interruptor a mano: si se elige "Gasto" con un importe negativo escrito,
 * se le quita el "-" para que el campo y el interruptor digan lo mismo.
 */
export function amountForKindChange(amount: string, kind: MovementKind): string {
  return kind === 'gasto' && isNegativeText(amount) ? amount.trim().slice(1).trimStart() : amount;
}

/**
 * Valida el formulario. El interruptor decide el signo (ingreso = negativo); el "-" escrito
 * solo sirve para activar "Ingreso" (ver `kindForAmountChange`), no lo vuelve a invertir.
 */
export function parseMovementForm(v: MovementFormValues, ym: number): MovementFormResult {
  const errors: Partial<Record<keyof MovementFormValues, string>> = {};

  const n = parseAmount(v.amount);
  if (!Number.isFinite(n)) errors.amount = 'Escribe un importe.';
  else if (r2(n) === 0) errors.amount = 'El importe no puede ser 0.';

  const concept = v.concept.trim();
  if (!concept) errors.concept = 'Escribe un concepto.';
  if (!v.category_id) errors.category_id = 'Elige una categoría.';

  const { min, max } = monthDateRange(ym);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date) || v.date < min || v.date > max) {
    errors.date = `La fecha debe ser de ${ymLabel(ym)}.`;
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      amount: r2(v.kind === 'ingreso' ? -Math.abs(n) : Math.abs(n)),
      concept,
      category_id: v.category_id,
      date: v.date,
      status: v.status,
    },
  };
}

/** Conceptos para autocompletar: sin repetidos, el uso más reciente primero. */
export function uniqueConcepts(
  rows: readonly Pick<Movement, 'concept' | 'created_at'>[],
  limit = 200,
): string[] {
  const sorted = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of sorted) {
    const c = r.concept.trim();
    const key = c.toLocaleLowerCase('es');
    if (!c || seen.has(key)) continue;
    seen.add(key);
    out.push(c);
    if (out.length >= limit) break;
  }
  return out;
}
