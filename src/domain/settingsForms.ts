// Ajustes (spec 03): formularios de general, categorías y recurrentes, y utilidades de la pantalla.
import { amountText, parseAmount, r2 } from './money';
import { bySortThenName } from './visibility';
import type { Category, Group, MovementStatus, Recurring, Settings } from './types';

type Errors<K extends string> = Partial<Record<K, string>>;
export type FormResult<T, K extends string> =
  { ok: true; value: T } | { ok: false; errors: Errors<K> };

const done = <T, K extends string>(value: T, errors: Errors<K>): FormResult<T, K> =>
  Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value };

/** Importe ≥ 0; vacío vale `emptyAs` si se indica. */
function nonNegative(text: string, emptyAs?: number): number | string {
  if (emptyAs !== undefined && text.trim() === '') return emptyAs;
  const n = parseAmount(text);
  if (!Number.isFinite(n)) return 'Escribe un importe.';
  if (n < 0) return 'No puede ser negativo.';
  return r2(n);
}

// ---------- General ----------

export type GeneralValues = Pick<Settings, 'base_income' | 'savings_default'>;
export type GeneralFormValues = Record<keyof GeneralValues, string>;

export const generalToForm = (s: GeneralValues): GeneralFormValues => ({
  base_income: amountText(s.base_income),
  savings_default: amountText(s.savings_default),
});

export function parseGeneralSettings(
  v: GeneralFormValues,
): FormResult<GeneralValues, keyof GeneralValues> {
  const errors: Errors<keyof GeneralValues> = {};
  const base = nonNegative(v.base_income);
  const savings = nonNegative(v.savings_default);
  if (typeof base === 'string') errors.base_income = base;
  if (typeof savings === 'string') errors.savings_default = savings;
  return done({ base_income: Number(base), savings_default: Number(savings) }, errors);
}

// ---------- Categorías ----------

export interface CategoryFormValues {
  name: string;
  grp: Group;
  budget: string;
  pool: string;
  external: boolean;
  active: boolean;
  sort: string;
}

export type CategoryFields = Omit<Category, 'id' | 'month_id'>;

/** El mayor `sort` + 1 (0 si no hay nada): lo nuevo va al final. */
export const nextSort = (items: readonly { sort: number }[]): number =>
  items.length === 0 ? 0 : Math.max(...items.map((i) => i.sort)) + 1;

export const emptyCategoryForm = (categories: readonly Category[]): CategoryFormValues => ({
  name: '',
  grp: 'opcional',
  budget: '',
  pool: '',
  external: false,
  active: true,
  sort: String(nextSort(categories)),
});

export const categoryToForm = (c: Category): CategoryFormValues => ({
  name: c.name,
  grp: c.grp,
  budget: amountText(c.budget),
  pool: c.pool ?? '',
  external: c.external,
  active: c.active,
  sort: String(c.sort),
});

/** `selfId`: la categoría que se edita (no cuenta como nombre repetido). */
export function parseCategoryForm(
  v: CategoryFormValues,
  categories: readonly Category[],
  selfId?: string,
): FormResult<CategoryFields, keyof CategoryFormValues> {
  const errors: Errors<keyof CategoryFormValues> = {};
  const name = v.name.trim();
  const key = name.toLocaleLowerCase('es');
  if (!name) errors.name = 'Escribe un nombre.';
  else if (
    categories.some((c) => c.id !== selfId && c.name.trim().toLocaleLowerCase('es') === key)
  ) {
    errors.name = 'Ya hay una categoría con ese nombre.';
  }
  const budget = nonNegative(v.budget, 0);
  if (typeof budget === 'string') errors.budget = budget;
  const sort = v.sort.trim();
  if (!/^-?\d+$/.test(sort)) errors.sort = 'Escribe un número entero.';

  return done(
    {
      name,
      grp: v.grp,
      budget: Number(budget),
      pool: v.pool.trim() || null,
      external: v.external,
      active: v.active,
      sort: Number(sort),
    },
    errors,
  );
}

/** Bolsas ya usadas, para sugerirlas en el campo "bolsa compartida". */
export function poolSuggestions(categories: readonly Category[]): string[] {
  const pools = new Set(categories.map((c) => c.pool?.trim()).filter((p): p is string => !!p));
  return [...pools].sort((a, b) => a.localeCompare(b, 'es'));
}

// ---------- Recurrentes ----------

export interface RecurringFormValues {
  concept: string;
  category_id: string;
  amount: string;
  /** "Es hucha o anualidad". */
  isFund: boolean;
  installments: string;
  /** Mes de la cuota 1 en formato `<input type="month">` ("2026-12"). */
  start_ym: string;
  /** Alias de la superhucha (solo huchas). */
  jar_group: string;
  /** "Pago aplazado (ya lo pagué)" (solo huchas, spec 07). */
  deferred: boolean;
  /** "Saldo inicial" (solo huchas que no son pagos aplazados, spec 01 §7). Vacío = 0. */
  initial_balance: string;
  /** "Nace como": estado del movimiento al abrir un mes. */
  initial_status: MovementStatus;
  active: boolean;
}

export type RecurringFields = Omit<Recurring, 'id' | 'sort'>;

export const ymToMonthInput = (ym: number): string =>
  `${Math.floor(ym / 100)}-${String(ym % 100).padStart(2, '0')}`;

export function monthInputToYm(s: string): number | null {
  const m = /^(\d{4})-(\d{2})$/.exec(s);
  if (!m) return null;
  const month = Number(m[2]);
  return month >= 1 && month <= 12 ? Number(m[1]) * 100 + month : null;
}

/** `ym`: mes propuesto para la cuota 1 si se marca como hucha. */
export const emptyRecurringForm = (category_id: string, ym: number): RecurringFormValues => ({
  concept: '',
  category_id,
  amount: '',
  isFund: false,
  installments: '',
  start_ym: ymToMonthInput(ym),
  jar_group: '',
  deferred: false,
  initial_balance: '',
  initial_status: 'previsto',
  active: true,
});

export const recurringToForm = (r: Recurring, ym: number): RecurringFormValues => ({
  concept: r.concept,
  category_id: r.category_id,
  amount: amountText(r.amount),
  isFund: r.installments != null,
  installments: r.installments != null ? String(r.installments) : '',
  start_ym: ymToMonthInput(r.start_ym ?? ym),
  jar_group: r.jar_group ?? '',
  deferred: r.deferred,
  initial_balance: r.initial_balance ? amountText(r.initial_balance) : '',
  initial_status: r.initial_status,
  active: r.active,
});

export function parseRecurringForm(
  v: RecurringFormValues,
): FormResult<RecurringFields, keyof RecurringFormValues> {
  const errors: Errors<keyof RecurringFormValues> = {};
  const concept = v.concept.trim();
  if (!concept) errors.concept = 'Escribe un concepto.';
  if (!v.category_id) errors.category_id = 'Elige una categoría.';
  const n = parseAmount(v.amount);
  if (!Number.isFinite(n)) errors.amount = 'Escribe un importe.';
  else if (r2(n) === 0) errors.amount = 'El importe no puede ser 0.';

  let installments: number | null = null;
  let start_ym: number | null = null;
  let jar_group: string | null = null;
  let deferred = false;
  let initial_balance = 0;
  if (v.isFund) {
    deferred = v.deferred;
    const text = v.installments.trim();
    installments = /^\d+$/.test(text) ? Number(text) : NaN;
    if (!(installments >= 2)) errors.installments = 'Una hucha tiene al menos 2 cuotas.';
    start_ym = monthInputToYm(v.start_ym);
    if (start_ym === null) errors.start_ym = 'Elige el mes de la cuota 1.';
    jar_group = v.jar_group.trim() || null;
    if (!deferred) {
      const text = v.initial_balance.trim();
      initial_balance = text ? parseAmount(text) : 0;
      if (!Number.isFinite(initial_balance)) errors.initial_balance = 'Escribe un importe.';
      else if (r2(initial_balance) < 0) {
        errors.initial_balance = 'El saldo inicial no puede ser negativo.';
      }
    }
  }

  return done(
    {
      concept,
      category_id: v.category_id,
      amount: r2(n),
      installments,
      start_ym,
      initial_status: v.initial_status,
      jar_group,
      deferred,
      initial_balance: r2(initial_balance),
      active: v.active,
    },
    errors,
  );
}

/** Superhuchas ya usadas, para sugerirlas en el formulario de recurrente. */
export function jarGroupSuggestions(recurring: readonly Recurring[]): string[] {
  const groups = new Set(recurring.map((r) => r.jar_group?.trim()).filter((g): g is string => !!g));
  return [...groups].sort((a, b) => a.localeCompare(b, 'es'));
}

export interface RecurringGroup {
  category: Category;
  items: Recurring[];
}

/** Recurrentes por categoría, en el orden de las categorías; dentro, por `sort`. */
export function groupRecurringByCategory(
  recurring: readonly Recurring[],
  categories: readonly Category[],
): RecurringGroup[] {
  return [...categories]
    .sort(bySortThenName)
    .map((category) => ({
      category,
      items: recurring.filter((r) => r.category_id === category.id).sort((a, b) => a.sort - b.sort),
    }))
    .filter((g) => g.items.length > 0);
}

// ---------- Copia de seguridad ----------

/** "cuentas-2026-12-03.json" con la fecha local. */
export const backupFileName = (d: Date = new Date()): string =>
  `cuentas-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
