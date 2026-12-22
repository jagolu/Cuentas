// Interfaz del repositorio (spec 02). Implementaciones: MemoryRepo (tests y modo demo) y SupabaseRepo.
// Todos los importes que entran y salen son `number` ya redondeados a 2 decimales.
import type {
  BudgetValues,
  Category,
  CoverInput,
  Debt,
  DebtPayment,
  ReplanMode,
  Month,
  MonthBudget,
  MonthPlan,
  Movement,
  JarBalanceMovement,
  Recurring,
  Settings,
  Summary,
} from '../domain';

export interface User {
  id: string;
  email: string;
}

/** Sin `id` se crea; con `id` se actualiza. */
/** `month_id` solo se indica al crear una categoría del mes; al editar se conserva. */
export type CategoryInput = Omit<Category, 'id' | 'month_id'> & {
  id?: string;
  month_id?: string | null;
};
export type RecurringInput = Omit<Recurring, 'id'> & { id?: string };
/**
 * `debt_payment_id` sin indicar: al crear vale `null` y al editar se conserva el que tuviera.
 * `sort` lo pone el Repo: al final de su categoría al crear o al cambiar de categoría; si no, se conserva.
 * `pay_group` también: `null` al crear o al cambiar de categoría; si no, se conserva (y un gasto
 * pagado por otra persona lo conserva aunque cambie de categoría, spec 07 §8).
 * `covers_movement_id` no se indica nunca: las compensaciones las crea `setMovementCovers`.
 * `extra_jar_id` (aportación extra a una hucha, spec 07 §11) como `debt_payment_id`: sin indicar,
 * `null` al crear y al editar se conserva.
 */
export type MovementInput = Omit<
  Movement,
  | 'id'
  | 'created_at'
  | 'cleared_at'
  | 'debt_payment_id'
  | 'sort'
  | 'pay_group'
  | 'covers_movement_id'
  | 'extra_jar_id'
  | 'offsets_movement_id'
> & {
  id?: string;
  debt_payment_id?: string | null;
  extra_jar_id?: string | null;
};
/**
 * `recurring_id` no se indica: al crear vale `null` y al editar se conserva (se cambia con
 * `linkDebtJar` y `unlinkDebtJar`).
 */
export type DebtInput = Omit<Debt, 'id' | 'recurring_id'> & { id?: string };
export type DebtPaymentInput = Omit<DebtPayment, 'id'> & { id?: string };

/** Lo que se puede corregir en la vista previa antes de abrir un mes. */
export type MonthOverrides = Partial<Pick<Month, 'base_income' | 'savings' | 'carry_over'>>;
export type MonthPatch = Partial<
  Pick<Month, 'base_income' | 'savings' | 'carry_over' | 'closed' | 'first_movement_id'>
>;

export interface ListClearedOptions {
  /** Momento de cobro (`cleared_at`, `domain/clearedKey`) exclusivo. */
  after?: string;
  limit?: number;
}

export interface MonthPreview {
  /** Mes existente más reciente anterior; de él sale el arrastre. */
  prev: Month | null;
  plan: MonthPlan;
}

export interface MonthData {
  /** Activas + inactivas con presupuesto o movimientos en el mes, ordenadas. */
  categories: Category[];
  budgets: MonthBudget[];
  /** Ordenados por `sort`, fecha y `created_at` (`domain/byMovementOrder`). */
  movements: Movement[];
  summary: Summary<Category>;
}

export interface HistoryEntry {
  month: Month;
  /** Calculado, o el guardado si los datos del mes se han borrado (spec 08). */
  summary: Pick<Summary, 'expected' | 'real' | 'pct' | 'savings'>;
}

export interface BackupJson {
  version: 1;
  exported_at: string;
  settings: Settings;
  categories: Category[];
  recurring: Recurring[];
  months: Month[];
  month_budgets: MonthBudget[];
  movements: Movement[];
  debts: Debt[];
  debt_payments: DebtPayment[];
}

export interface Repo {
  // auth
  currentUser(): Promise<User | null>;
  signIn(email: string, password: string): Promise<User>;
  signOut(): Promise<void>;

  // settings
  getSettings(): Promise<Settings>;
  saveSettings(patch: Partial<Settings>): Promise<void>;

  // configuración
  /** Ordenadas por `sort` y nombre. */
  listCategories(): Promise<Category[]>;
  saveCategory(c: CategoryInput): Promise<string>;
  /** Falla si la categoría tiene movimientos: en ese caso hay que desactivarla. */
  deleteCategory(id: string): Promise<void>;
  /** Ordenados por `sort`. */
  listRecurring(): Promise<Recurring[]>;
  saveRecurring(r: RecurringInput): Promise<string>;
  /** Si pagaba una deuda (spec 07 §9), la deuda se queda sin hucha. */
  deleteRecurring(id: string): Promise<void>;
  /** No hay categorías: toca la pantalla "primera vez". */
  isEmpty(): Promise<boolean>;
  /** Carga la configuración del Excel (`domain/seed`). Falla si ya hay categorías. */
  seedFromExcel(): Promise<void>;

  // meses
  /** Del más reciente al más antiguo. */
  listMonths(): Promise<Month[]>;
  getMonth(ym: number): Promise<Month | null>;
  previewNewMonth(ym: number): Promise<MonthPreview>;
  /** Inserta mes, presupuestos y movimientos previstos de forma atómica. Falla si ya existe. */
  openMonth(ym: number, overrides?: MonthOverrides): Promise<Month>;
  saveMonth(id: string, patch: MonthPatch): Promise<void>;
  /** Borra en cascada presupuestos y movimientos del mes. */
  deleteMonth(id: string): Promise<void>;
  /**
   * Borra los datos de un mes cerrado y terminado, y guarda su resumen en `snapshot` (spec 08),
   * atómico (`domain/planPurge`). Conserva los movimientos de Atrasos y de Banco. Falla con los
   * errores de `domain/purgeError`.
   */
  purgeMonth(id: string): Promise<void>;
  monthData(month: Month): Promise<MonthData>;
  /** Crea la fila (0/0) si no existía. */
  saveBudget(monthId: string, categoryId: string, patch: Partial<BudgetValues>): Promise<void>;

  // movimientos y banco
  /**
   * Si está enlazado a un abono pendiente, lo sincroniza (`domain/debtSyncFor`): importe del
   * previsto, pagado, o pagado de más con `replan`. Si se pagó de menos no lo toca: la app
   * ofrece replanificar.
   * Si es un gasto pagado por otra(s) persona(s) (spec 07 §8): falla si pasa a ingreso o baja de
   * la suma de sus partes (`domain/coverAmountError`); sus compensaciones toman la fecha y, si
   * cambia de categoría o de mes, se van con él y siguen en el mismo grupo.
   */
  saveMovement(m: MovementInput): Promise<string>;
  /**
   * Si era el marcador del banco o el primer gasto del mes, esa marca pasa a `null`. Si es un
   * gasto pagado por otra(s) persona(s), se borran también sus compensaciones y sus abonos; falla
   * si alguna parte ya está pagada (spec 07 §8.8). Borrar el ingreso I de una devolución es
   * deshacerla (se van su ajuste J y su abono R); borrar J falla.
   */
  deleteMovement(id: string): Promise<void>;
  /**
   * Pago por otra(s) persona(s) (spec 07 §8 y §8.6), atómico: el gasto queda enlazado a
   * exactamente estas personas. Por cada una, crea o cambia su compensación (ingreso interno de
   * −X) y su abono (−X, pagado) en la deuda, y reabre la deuda si estaba saldada; las compensaciones
   * nuevas entran en el grupo del gasto (o en uno nuevo, "Cena · Carlos y Ana"). Las personas que
   * ya no están pierden su compensación y su abono. Con `[]` quita el enlace (el gasto sale del
   * grupo si se queda solo). Falla con los errores de `domain/coversError`, o si quita o cambia
   * una parte ya pagada (`domain/coversLockError`).
   */
  setMovementCovers(movementId: string, covers: readonly CoverInput[]): Promise<void>;
  /** Orden de los pagos de una categoría en el Mes: cada id toma su posición (`sort` 0, 1, 2…). */
  reorderMovements(ids: string[]): Promise<void>;
  /**
   * Grupo de pagos del Mes (migración 0009): los `ids` pasan al grupo `name` (recortado), o a
   * ninguno con `null`. Agrupar, renombrar, quitar pagos y desagrupar son llamadas a esto.
   */
  setPayGroup(ids: string[], name: string | null): Promise<void>;
  /** `null` si no existe (p. ej. para pintar el marcador del banco). */
  getMovement(id: string): Promise<Movement | null>;
  /** Previstos de todos los meses, por mes y fecha. */
  listPending(): Promise<Movement[]>;
  /**
   * Cobrados de todos los meses, el cobrado más recientemente primero (`cleared_at`).
   * `after`: solo los cobrados después de ese momento (apuntados tras el marcador, spec 04).
   */
  listCleared(opts?: ListClearedOptions): Promise<Movement[]>;
  setCheckpoint(id: string | null): Promise<void>;
  /** Conceptos usados en cualquier mes, sin repetidos y el más reciente primero (autocompletar). */
  listConcepts(): Promise<string[]>;

  // atrasos (spec 07)
  /** Ordenadas por `sort` y nombre. */
  listDebts(): Promise<Debt[]>;
  /** Falla si la categoría no existe, o si se le pone categoría mientras se paga con una hucha. */
  saveDebt(d: DebtInput): Promise<string>;
  /**
   * Borra en cascada sus abonos; sus movimientos se quedan sin enlace, salvo las compensaciones
   * de pagos por otra persona, que se borran.
   */
  deleteDebt(id: string): Promise<void>;
  /** Todos los abonos, en una sola consulta, por mes. */
  listDebtPayments(): Promise<DebtPayment[]>;
  /** Falla si la deuda no existe. */
  saveDebtPayment(p: DebtPaymentInput): Promise<string>;
  /**
   * Su movimiento, si lo tiene, se queda sin enlace. Si es el abono de un pago por otra persona,
   * su compensación se borra (el gasto se queda). Falla si esa parte ya está pagada o si es su
   * devolución R (spec 07 §8.8: se quita con `undoRepayCover`).
   */
  deleteDebtPayment(id: string): Promise<void>;
  /**
   * «Me lo ha pagado» (spec 07 §8.8), atómico: aplica `domain/planRepay` al abono A de una
   * compensación. En el mes del gasto, la compensación pasa a cobrado con `date`; en un mes
   * posterior, se crean ahí el ingreso I y el ajuste J (en `categoryId`). En los dos casos, el
   * abono R (+X, pagado) devuelve A. Falla con los errores de `planRepay`.
   */
  repayCover(paymentId: string, date: string, categoryId: string | null): Promise<void>;
  /** Deshace «Me lo ha pagado», desde el abono A o desde R (`domain/planUndoRepay`). */
  undoRepayCover(paymentId: string): Promise<void>;
  /** Movimientos enlazados a un abono (`debt_payment_id` no nulo), de todos los meses. */
  listDebtMovements(): Promise<Movement[]>;
  /**
   * Aplica `domain/replan` de forma atómica: el abono pasa a pagado con `paidAmount` y la
   * diferencia se recoloca según `mode`. Los previstos enlazados siguen a sus abonos
   * (importe nuevo, o borrados si el abono desaparece).
   */
  replanDebtPayment(id: string, paidAmount: number, mode: ReplanMode): Promise<void>;
  /** Movimientos de un recurrente en todos los meses (p. ej. las cuotas de una hucha). */
  listRecurringMovements(recurringId: string): Promise<Movement[]>;
  /**
   * Movimientos con `recurring_id` o `extra_jar_id` (aportación extra, spec 07 §11) de todos los
   * meses, con el `ym` de su mes, en una sola carga (saldo de las huchas, spec 01 §7), más lo
   * aportado en los meses con los datos borrados (`domain/snapshotJarMovements`).
   */
  listJarMovements(): Promise<JarBalanceMovement[]>;
  /**
   * Pagar una deuda `debo` con una hucha (spec 07 §9.1), de forma atómica: aplica
   * `domain/planJarLink` (pendientes sustituidos, abonos nuevos y cuotas de meses que ya existen
   * enlazadas), pone la hucha en la deuda y le quita la categoría. Falla con los errores de
   * `domain/jarLinkError`.
   */
  linkDebtJar(debtId: string, recurringId: string, firstYm: number): Promise<void>;
  /**
   * Dejar de pagar con la hucha (§9.4): la deuda se queda sin hucha y sus cuotas previstas
   * pierden el enlace con los abonos. Los abonos y las cuotas cobradas o internas no cambian.
   */
  unlinkDebtJar(debtId: string): Promise<void>;

  // histórico y copia
  /** Del más reciente al más antiguo, en una sola carga. */
  history(): Promise<HistoryEntry[]>;
  exportAll(): Promise<BackupJson>;
}
