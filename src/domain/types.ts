// Tipos del dominio. Los importes son `number` ya normalizados (Supabase puede devolver `numeric` como string).

import type { SummaryTones } from './summaryView';

export type Group = 'fijo' | 'opcional';
/**
 * previsto: aún no cobrado (naranja) · cobrado: ya en el banco (verde) ·
 * interno: no pasa por el banco, p. ej. ajustes o huchas internas (azul). Cuenta como cobrado.
 */
export type MovementStatus = 'previsto' | 'cobrado' | 'interno';

export interface Settings {
  base_income: number;
  savings_default: number;
  bank_checkpoint_id: string | null;
}

export interface Category {
  id: string;
  name: string;
  grp: Group;
  /** Presupuesto mensual "libre" (bloque "Static PREV"). */
  budget: number;
  /** Categorías con el mismo texto comparten presupuesto. */
  pool: string | null;
  /** Se paga desde otra cuenta (Caja Rural). */
  external: boolean;
  sort: number;
  active: boolean;
  /** Categoría solo para ese mes (p. ej. un viaje): no se copia a los meses nuevos. */
  month_id: string | null;
}

export interface Recurring {
  id: string;
  category_id: string;
  concept: string;
  amount: number;
  /** Huchas o anualidades: N cuotas, la 1/N cae en `start_ym`. */
  installments: number | null;
  start_ym: number | null;
  /** Estado con el que nace el movimiento al abrir un mes. */
  initial_status: MovementStatus;
  /** Alias de la "superhucha": las huchas con el mismo texto se agrupan en el mes. */
  jar_group: string | null;
  /** Pago aplazado: ya lo pagué entero y me lo devuelvo en cuotas (spec 07). Solo con `installments`. */
  deferred: boolean;
  /**
   * Saldo inicial de la hucha (spec 01 §7, migración 0013): lo ahorrado antes de apuntar sus
   * cuotas en la app. ≥ 0; 0 si no es hucha o es un pago aplazado.
   */
  initial_balance: number;
  active: boolean;
  sort: number;
}

export interface Month {
  id: string;
  /** YYYYMM, p. ej. 202612 */
  ym: number;
  base_income: number;
  savings: number;
  /** Resto del mes anterior (+ sobró, − me pasé). */
  carry_over: number;
  closed: boolean;
  /** Primer gasto imputado en el mes (el amarillo del Excel). */
  first_movement_id: string | null;
  /** Resumen guardado al borrar los datos del mes (spec 08, migración 0020); sin él, los conserva. */
  snapshot?: MonthSnapshot | null;
}

/** Lo que queda de un mes cuyos datos se han borrado (spec 08). */
export interface MonthSnapshot {
  version: 1;
  savings: number;
  expected: GroupTotals;
  real: GroupTotals;
  pct: Summary['pct'];
  /** Colores del Histórico en el momento de borrar. */
  tones: SummaryTones;
  /** Total gastado en cada categoría (las que tuvieron gasto). */
  categories: { category_id: string; name: string; grp: Group; spent: number }[];
  /** Aportado a cada hucha por los movimientos borrados (spec 01 §7). */
  jars: { recurring_id: string; amount: number }[];
}

export interface MonthBudget {
  month_id: string;
  category_id: string;
  original: number;
  prevision: number;
}

export interface Movement {
  id: string;
  month_id: string;
  category_id: string;
  /** Fecha ISO `YYYY-MM-DD`. */
  date: string;
  /** Positivo = gasto. Negativo = ingreso o devolución. */
  amount: number;
  concept: string;
  status: MovementStatus;
  recurring_id: string | null;
  /** Abono de deuda al que corresponde (spec 07). */
  debt_payment_id: string | null;
  /** Posición dentro de su categoría en el mes (migración 0008). Empates: fecha y `created_at`. */
  sort: number;
  /**
   * Grupo de pagos (migración 0009): los de una misma categoría con el mismo nombre salen en el
   * Mes en una sola línea azul con la suma. Solo visual. null = pago suelto.
   */
  pay_group: string | null;
  /**
   * Compensación de un "pago por otra persona" (spec 07 §8, migración 0010): id del gasto cuya
   * parte de otra persona anula este ingreso interno. null en el resto de movimientos.
   */
  covers_movement_id: string | null;
  /**
   * Aportación extra a una hucha (spec 07 §11, migración 0014): id del recurrente con cuotas al
   * que se enlaza un gasto ya cobrado. Solo es un enlace: no cambia la cuota ni los cálculos.
   */
  extra_jar_id: string | null;
  /**
   * Ajuste J de una devolución apuntada en un mes posterior (spec 07 §8.8, migración 0019): id del
   * ingreso I al que acompaña (suman 0). Se borra con él. null en el resto de movimientos.
   */
  offsets_movement_id: string | null;
  created_at: string;
  /**
   * Momento en que pasó a `cobrado` (migración 0017): al crearlo ya cobrado, su `created_at`; al
   * cobrar un previsto, ese instante. null si no está cobrado. Lo pone la base de datos (trigger),
   * no la app. Es lo que compara «Apuntados después del marcador» (spec 04).
   */
  cleared_at: string | null;
}

// ---------- Entradas mínimas de los cálculos ----------

/** Lo que necesitan los cálculos de una categoría (una `Category` completa también vale). */
export interface CalcCategory {
  id: string;
  grp: Group;
  budget?: number;
  pool?: string | null;
  external?: boolean;
}

export type CalcMovement = Pick<Movement, 'category_id' | 'amount' | 'status'>;
export type BudgetValues = Pick<MonthBudget, 'original' | 'prevision'>;
/** Presupuestos del mes por `category_id`. */
export type BudgetMap = Partial<Record<string, BudgetValues>>;
export type MonthTotals = Pick<Month, 'base_income' | 'savings' | 'carry_over'>;

// ---------- Resultados ----------

export interface CategoryCalc {
  original: number;
  prevision: number;
  /** Suma de movimientos, incluidos los previstos. */
  spent: number;
  /** Parte de `spent` que aún no se ha cobrado. */
  pending: number;
  /** Presupuesto aún sin gastar: la línea "(PREV)". */
  remaining: number;
  /** "EXTRA-->": exceso sobre el presupuesto original. */
  extra: number;
  /** Lo que se pasa pero lo cubre otra categoría de la bolsa. */
  covered: number;
  /** spent + remaining: lo que cuenta en el resumen. */
  total: number;
}

export type CategoryRow<C extends CalcCategory = CalcCategory> = C & CategoryCalc;

export interface PoolInfo {
  name: string;
  members: string[];
  prevision: number;
  spent: number;
  original: number;
  extra: number;
}

export interface GroupTotals {
  fijos: number;
  opcionales: number;
  ahorro: number;
  resto: number;
}

export interface Summary<C extends CalcCategory = CalcCategory> {
  base: number;
  carry: number;
  savings: number;
  rows: CategoryRow<C>[];
  pools: Record<string, PoolInfo>;
  expected: GroupTotals;
  real: GroupTotals;
  pct: { fijos: number; opcionales: number; ahorro: number };
  /** "Caixa" = Base − Σ total de categorías externas. */
  toMainAccount: number;
  /** Σ importes de movimientos previstos. */
  pendingTotal: number;
  /** Σ remaining: previsto pero aún sin apuntar. */
  budgetLeft: number;
  /** Lo que queda si no se cobra ningún previsto: base + arrastre − ahorro − lo ya cobrado o interno. */
  available: number;
  /** `available` menos los previstos sin cobrar: lo que no está comprometido en ningún pago apuntado. */
  unassigned: number;
}

// ---------- Abrir mes ----------

export type NewMonth = Omit<Month, 'id' | 'snapshot'>;
export type NewMonthBudget = Omit<MonthBudget, 'month_id'>;
/** Al abrir el mes nacen con `sort` 0 (orden de la plantilla) y sin grupo de pagos. */
export type NewMovement = Omit<
  Movement,
  | 'id'
  | 'month_id'
  | 'created_at'
  | 'cleared_at'
  | 'sort'
  | 'pay_group'
  | 'covers_movement_id'
  | 'extra_jar_id'
  | 'offsets_movement_id'
>;

export interface MonthPlan {
  month: NewMonth;
  budgets: NewMonthBudget[];
  movements: NewMovement[];
}
