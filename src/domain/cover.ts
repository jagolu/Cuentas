// Pago por otra persona (spec 07 §8): un gasto G que es, en todo o en parte, de alguien que me
// debe. La parte X se anula con una compensación K (ingreso interno de −X en la misma categoría)
// y se suma a la deuda con un abono A de −X ya pagado. G y K van juntos en un grupo de pagos.
import type { Debt, DebtPayment } from './atrasos';
import { eur, parseAmount, r2 } from './money';
import { isJarMovement } from './movementMarks';
import type { RecurringById } from './movementMarks';
import { PAY_GROUP_MAX } from './payGroups';
import type { Movement } from './types';

/** Lo que se enlaza: a qué deuda y qué parte del gasto (X > 0). */
export interface CoverInput {
  debt_id: string;
  amount: number;
}

/** Concepto de la compensación K: "Carlos (su parte)". */
export const coverConcept = (debt: Pick<Debt, 'name'>): string => `${debt.name.trim()} (su parte)`;

/** La compensación de un gasto, si la tiene. */
export function coverOf<M extends Pick<Movement, 'covers_movement_id'>>(
  movements: readonly M[],
  movementId: string,
): M | undefined {
  return movements.find((m) => m.covers_movement_id === movementId);
}

/** Todas las compensaciones de un gasto, una por persona (§8.6), en el orden en que están. */
export function coversOf<M extends Pick<Movement, 'covers_movement_id'>>(
  movements: readonly M[],
  movementId: string,
): M[] {
  return movements.filter((m) => m.covers_movement_id === movementId);
}

/** La parte de la otra persona (X, positiva) según su compensación. */
export const coverShare = (cover: Pick<Movement, 'amount'>): number => r2(-cover.amount) + 0;

/** Suma de las partes (Σ X). */
export const coversTotal = (covers: readonly Pick<CoverInput, 'amount'>[]): number =>
  covers.reduce((sum, c) => r2(sum + c.amount), 0);

/**
 * Enlaces guardados de un gasto (deuda y parte de cada persona), a partir de sus compensaciones y
 * de los abonos de éstas. Una compensación sin abono no cuenta.
 */
export function savedCoversOf(
  movements: readonly Pick<Movement, 'amount' | 'covers_movement_id' | 'debt_payment_id'>[],
  payments: readonly Pick<DebtPayment, 'id' | 'debt_id'>[],
  movementId: string,
): CoverInput[] {
  return coversOf(movements, movementId).flatMap((k) => {
    const debtId = payments.find((p) => p.id === k.debt_payment_id)?.debt_id;
    return debtId ? [{ debt_id: debtId, amount: coverShare(k) }] : [];
  });
}

/** Deudas a las que se puede enlazar un gasto: las `me_deben`, primero abiertas y luego saldadas. */
export function coverDebtOptions<D extends Pick<Debt, 'direction' | 'closed'>>(
  debts: readonly D[],
): { open: D[]; closed: D[] } {
  const owed = debts.filter((d) => d.direction === 'me_deben');
  return { open: owed.filter((d) => !d.closed), closed: owed.filter((d) => d.closed) };
}

/**
 * Si un movimiento se puede pagar por otra persona: no es una cuota de hucha, ni el movimiento de
 * un abono, ni una compensación. El signo (tiene que ser un gasto) se comprueba aparte.
 */
export function canCover(
  m: Pick<Movement, 'recurring_id' | 'debt_payment_id' | 'covers_movement_id'>,
  recurring: RecurringById,
): boolean {
  return (
    !isJarMovement(m, recurring) && m.debt_payment_id === null && m.covers_movement_id === null
  );
}

/**
 * Error de "Su parte" en el formulario, o null si vale. `savedShare`: la parte que ya estaba
 * guardada; si no cambia y es el gasto el que ha bajado, el mensaje lo dice así.
 */
export function coverShareError(
  expense: number,
  share: number,
  savedShare: number | null = null,
): string | null {
  if (!Number.isFinite(share) || r2(share) <= 0) return 'La parte tiene que ser mayor que 0.';
  if (r2(share) > r2(expense)) {
    return savedShare !== null && r2(share) === r2(savedShare)
      ? coverAmountError(expense, share)
      : `No puede ser mayor que el gasto (${eur(expense)}).`;
  }
  return null;
}

/**
 * Error al guardar un gasto ya enlazado con otro importe, o null si vale (§8.3). `share`: la suma
 * de las partes; `people`: cuántas personas son (§8.6).
 */
export function coverAmountError(amount: number, share: number, people = 1): string | null {
  if (r2(amount) <= 0) {
    return 'Un ingreso no se puede pagar por otra persona; quita antes el enlace.';
  }
  if (r2(amount) < r2(share)) {
    return people > 1
      ? `Sus partes (${eur(share)}) suman más que el gasto.`
      : `Su parte (${eur(share)}) es mayor que el gasto.`;
  }
  return null;
}

/** Error al enlazar un gasto a una deuda, o null si vale. Lo comprueba el Repo antes de escribir. */
export function coverError(
  movement: Pick<Movement, 'amount' | 'recurring_id' | 'debt_payment_id' | 'covers_movement_id'>,
  debt: Pick<Debt, 'direction'> | undefined,
  share: number,
  recurring: RecurringById,
): string | null {
  if (!debt) return 'Elige quién te lo debe.';
  if (debt.direction !== 'me_deben') return 'Solo se puede enlazar a alguien que te debe.';
  if (!canCover(movement, recurring)) {
    return 'Este movimiento no se puede pagar por otra persona.';
  }
  if (r2(movement.amount) <= 0) return 'Solo un gasto se puede pagar por otra persona.';
  return coverShareError(movement.amount, share);
}

/**
 * Error al dejar un gasto enlazado a estas personas (§8.6), o null si vale: cada una como en
 * `coverError`, sin repetir deuda y sin que la suma pase del gasto. Lista vacía = quitar el enlace.
 */
export function coversError(
  movement: Pick<Movement, 'amount' | 'recurring_id' | 'debt_payment_id' | 'covers_movement_id'>,
  covers: readonly { debt: Pick<Debt, 'id' | 'direction'> | undefined; amount: number }[],
  recurring: RecurringById,
): string | null {
  const seen = new Set<string>();
  for (const c of covers) {
    const error = coverError(movement, c.debt, c.amount, recurring);
    if (error) return error;
    if (c.debt && seen.has(c.debt.id)) return 'Esa persona ya está en la lista.';
    if (c.debt) seen.add(c.debt.id);
  }
  if (r2(coversTotal(covers)) > r2(movement.amount)) {
    return `Entre todos no puede pasar del gasto (${eur(movement.amount)}).`;
  }
  return null;
}

const sameName = (a: string, b: string) =>
  a.trim().toLocaleLowerCase('es') === b.trim().toLocaleLowerCase('es');

/** "Carlos", "Carlos y Ana", "Carlos, Ana y Lucía". */
export function joinNames(names: readonly string[]): string {
  const clean = names.map((n) => n.trim());
  if (clean.length <= 1) return clean[0] ?? '';
  return `${clean.slice(0, -1).join(', ')} y ${clean[clean.length - 1]}`;
}

/**
 * Nombre del grupo de G y sus K: "Cena · Carlos" o "Cena · Carlos y Ana" (§8.6), recortado a
 * `PAY_GROUP_MAX`. Si ya hay un grupo con ese nombre en la categoría (`taken`), se añade " (2)",
 * " (3)"…
 */
export function coverGroupName(
  concept: string,
  debts: Pick<Debt, 'name'> | readonly Pick<Debt, 'name'>[],
  taken: readonly string[] = [],
): string {
  const list = 'name' in debts ? [debts] : debts;
  const base = `${concept.trim()} · ${joinNames(list.map((d) => d.name))}`;
  const fit = (suffix: string) => `${base.slice(0, PAY_GROUP_MAX - suffix.length).trim()}${suffix}`;
  for (let n = 1; ; n++) {
    const name = fit(n === 1 ? '' : ` (${n})`);
    if (!taken.some((t) => sameName(t, name))) return name;
  }
}

/**
 * Grupo con el que se queda G al quitar el enlace: el suyo si en la categoría quedan otros pagos
 * con ese grupo (aparte de G y las compensaciones que se quitan, `coverIds`); si no, ninguno.
 */
export function groupAfterUncover(
  movements: readonly Pick<Movement, 'id' | 'category_id' | 'month_id' | 'pay_group'>[],
  expense: Pick<Movement, 'id' | 'category_id' | 'month_id' | 'pay_group'>,
  coverIds: string | readonly string[],
): string | null {
  const group = expense.pay_group?.trim();
  if (!group) return null;
  const removed = new Set(typeof coverIds === 'string' ? [coverIds] : coverIds);
  const others = movements.some(
    (m) =>
      m.id !== expense.id &&
      !removed.has(m.id) &&
      m.month_id === expense.month_id &&
      m.category_id === expense.category_id &&
      sameName(m.pay_group ?? '', group),
  );
  return others ? expense.pay_group : null;
}

/**
 * Qué se quita de Atrasos al quitar el enlace o borrar el gasto, para los avisos: "la parte de
 * Carlos (30,00 €) de lo que te debe" o, con varias personas (§8.6), "de lo que te deben la parte
 * de Carlos (30,00 €) y la de Ana (20,00 €)".
 */
export function uncoverText(parts: readonly { name: string; amount: number }[]): string {
  const [first, ...rest] = parts;
  if (!first) return '';
  const part = (p: { name: string; amount: number }) => `${p.name.trim()} (${eur(p.amount)})`;
  if (rest.length === 0) return `la parte de ${part(first)} de lo que te debe`;
  return `de lo que te deben ${joinNames([`la parte de ${part(first)}`, ...rest.map((p) => `la de ${part(p)}`)])}`;
}

/** Valor de "Quién" para crear la deuda en el momento ("+ Nueva persona…"). */
export const NEW_COVER_DEBT = 'nueva';

/** Enlace con una deuda que aún no existe: se crea con ese nombre al guardar. */
export interface NewDebtCover {
  new_debt_name: string;
  amount: number;
}

export type CoverTarget = CoverInput | NewDebtCover;

export const isNewDebtCover = (t: CoverTarget): t is NewDebtCover => 'new_debt_name' in t;

/** Una fila del bloque "Lo pagué por otra persona": una persona y su parte. */
export interface CoverPersonValues {
  /** Id de la deuda, o `NEW_COVER_DEBT` para crearla. */
  debtId: string;
  /** Nombre de la deuda nueva. */
  newName: string;
  /** "Su parte", texto tal cual. */
  share: string;
}

/** Lo que hay en el bloque "Lo pagué por otra persona" del formulario de movimiento. */
export interface CoverFormValues {
  on: boolean;
  /** Una fila por persona (§8.6); al menos una. */
  people: CoverPersonValues[];
}

export type CoverPersonErrors = { debt?: string; newName?: string; share?: string };

/** Errores por fila (mismo orden que `people`) y, aparte, el de la suma de las partes. */
export type CoverFormErrors = { people: CoverPersonErrors[]; total?: string };

export type CoverFormResult =
  { ok: true; value: CoverTarget[] } | { ok: false; errors: CoverFormErrors };

const hasErrors = (e: CoverPersonErrors) => Boolean(e.debt || e.newName || e.share);

/**
 * Valida el bloque. `amount`: el importe del movimiento ya con signo (NaN si no es válido).
 * `saved`: los enlaces guardados, si el gasto ya estaba enlazado. `debts`: las que existen, para
 * no crear otra con el mismo nombre. Sin marcar devuelve una lista vacía (quitar el enlace).
 */
export function parseCoverForm(
  v: CoverFormValues,
  amount: number,
  saved: readonly CoverInput[] = [],
  debts: readonly Pick<Debt, 'name' | 'direction'>[] = [],
): CoverFormResult {
  if (!v.on) return { ok: true, value: [] };
  const single = v.people.length === 1;
  const income = Number.isFinite(amount) && r2(amount) <= 0;
  const usedDebts = new Set<string>();
  const usedNames: string[] = [];
  const people = v.people.map((p): CoverPersonErrors => {
    const errors: CoverPersonErrors = {};
    const creating = p.debtId === NEW_COVER_DEBT;
    const newName = p.newName.trim();
    if (!p.debtId) errors.debt = 'Elige quién te lo debe.';
    else if (creating && !newName) errors.newName = 'Escribe su nombre.';
    else if (creating) {
      const same = debts.find((d) => sameName(d.name, newName));
      if (same) {
        errors.newName =
          same.direction === 'me_deben'
            ? 'Ya hay una deuda con ese nombre: elígela en la lista.'
            : 'Ya hay una deuda con ese nombre.';
      } else if (usedNames.some((n) => sameName(n, newName))) {
        errors.newName = 'Esa persona ya está en la lista.';
      }
      usedNames.push(newName);
    } else if (usedDebts.has(p.debtId)) {
      errors.debt = 'Esa persona ya está en la lista.';
    }
    if (p.debtId && !creating) usedDebts.add(p.debtId);

    const share = parseAmount(p.share);
    if (income) {
      // Con un ingreso el error va una sola vez, en la primera fila.
      if (p === v.people[0]) errors.share = coverAmountError(amount, share) ?? undefined;
    } else {
      const savedShare = saved.length === 1 ? (saved[0]?.amount ?? null) : null;
      const error = Number.isFinite(amount)
        ? coverShareError(amount, share, single ? savedShare : null)
        : Number.isFinite(share) && r2(share) > 0
          ? null
          : 'La parte tiene que ser mayor que 0.';
      if (error) errors.share = error;
    }
    return errors;
  });

  let total: string | undefined;
  if (!single && !income && Number.isFinite(amount) && !people.some((e) => e.share)) {
    const sum = r2(v.people.reduce((s, p) => s + parseAmount(p.share), 0));
    if (sum > r2(amount)) {
      const unchanged =
        saved.length === v.people.length &&
        v.people.every((p) =>
          saved.some((c) => c.debt_id === p.debtId && r2(c.amount) === r2(parseAmount(p.share))),
        );
      total = unchanged
        ? (coverAmountError(amount, sum, v.people.length) ?? undefined)
        : `Entre todos no puede pasar del gasto (${eur(amount)}).`;
    }
  }

  if (people.some(hasErrors) || total) {
    return { ok: false, errors: total ? { people, total } : { people } };
  }
  const value = v.people.map((p): CoverTarget => {
    const share = r2(parseAmount(p.share));
    return p.debtId === NEW_COVER_DEBT
      ? { new_debt_name: p.newName.trim(), amount: share }
      : { debt_id: p.debtId, amount: share };
  });
  return { ok: true, value };
}

/**
 * Parte por defecto de una fila nueva (§8.6): lo que queda sin repartir del gasto, si es mayor que
 * 0; si no, vacía. `amount`: el importe del gasto tal cual se escribió.
 */
export function remainingShare(amount: number, people: readonly CoverPersonValues[]): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const sum = people.reduce((s, p) => {
    const share = parseAmount(p.share);
    return Number.isFinite(share) && share > 0 ? r2(s + share) : s;
  }, 0);
  return Math.max(0, r2(amount - sum));
}

/**
 * Deuda que se crea desde el formulario de movimiento: "me debe", con total 0 (lo que debe es
 * solo su parte, que entra como abono negativo), sin categoría y al final de la lista.
 */
export function newCoverDebt(
  name: string,
  debts: readonly Pick<Debt, 'sort'>[],
): Omit<Debt, 'id' | 'recurring_id'> {
  return {
    name: name.trim(),
    direction: 'me_deben',
    total: 0,
    category_id: null,
    note: '',
    closed: false,
    sort: debts.reduce((max, d) => Math.max(max, d.sort + 1), 0),
  };
}
