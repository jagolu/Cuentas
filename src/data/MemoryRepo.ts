// Repositorio en memoria: tests y "modo demo" sin Supabase.
// Imita las reglas de supabase/migrations/0001_init.sql (cascadas, restrict, set null).
// Persistencia opcional: si se le pasa un `storage` (p. ej. localStorage), guarda todo tras cada cambio.
import {
  SEED_CATEGORIES,
  SEED_RECURRING,
  SEED_SETTINGS,
  backfillClearedAt,
  bySortThenName,
  clearedAt,
  clearedKey,
  coverAmountError,
  coverConcept,
  coversLockError,
  coversError,
  coverGroupName,
  coversOf,
  coverShare,
  debtMovementAmount,
  debtSyncFor,
  groupAfterUncover,
  jarLinkError,
  jarUnlinkMovementIds,
  nextMovementSort,
  openMonthPaymentUpdates,
  isRepaid,
  payGroupOf,
  planJarLink,
  planNewMonth,
  planPurge,
  planRepay,
  planUndoRepay,
  purgedJarStartError,
  purgeError,
  r2,
  REPAY_OFFSET_DELETE_ERROR,
  repaidLockError,
  repayPieceEditError,
  repayPieceOf,
  replan,
  snapshotJarMovements,
  uniqueConcepts,
  ymLabel,
} from '../domain';
import type {
  BudgetValues,
  Category,
  CoverInput,
  Debt,
  DebtPayment,
  ReplanMode,
  Month,
  MonthBudget,
  Movement,
  JarBalanceMovement,
  Recurring,
  Settings,
} from '../domain';
import {
  applyOverrides,
  buildHistory,
  buildMonthData,
  byDateThenCreated,
  previousMonth,
} from './derive';
import type {
  BackupJson,
  CategoryInput,
  DebtInput,
  DebtPaymentInput,
  HistoryEntry,
  ListClearedOptions,
  MonthData,
  MonthOverrides,
  MonthPatch,
  MonthPreview,
  MovementInput,
  RecurringInput,
  Repo,
  User,
} from './Repo';

export const DEMO_USER: User = { id: 'demo', email: 'demo@cuentas.local' };

/** Lo mínimo de `Storage` que necesita la persistencia (localStorage lo cumple). */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface MemoryRepoOptions {
  storage?: KeyValueStorage;
  storageKey?: string;
  /** Reloj inyectable para tests. */
  now?: () => Date;
  newId?: () => string;
}

interface State {
  settings: Settings;
  categories: Category[];
  recurring: Recurring[];
  months: Month[];
  month_budgets: MonthBudget[];
  movements: Movement[];
  debts: Debt[];
  debt_payments: DebtPayment[];
}

const emptyState = (): State => ({
  debts: [],
  debt_payments: [],
  settings: { base_income: 0, savings_default: 0, bank_checkpoint_id: null },
  categories: [],
  recurring: [],
  months: [],
  month_budgets: [],
  movements: [],
});

const clone = <T>(value: T): T => structuredClone(value);

export class MemoryRepo implements Repo {
  private state: State;
  private signedIn = true;
  private lastTimestamp = 0;
  private readonly storage: KeyValueStorage | undefined;
  private readonly storageKey: string;
  private readonly now: () => Date;
  private readonly newId: () => string;

  constructor(options: MemoryRepoOptions = {}) {
    this.storage = options.storage;
    this.storageKey = options.storageKey ?? 'cuentas-demo';
    this.now = options.now ?? (() => new Date());
    this.newId = options.newId ?? (() => crypto.randomUUID());
    this.state = this.load();
  }

  // ---------- auth ----------

  async currentUser(): Promise<User | null> {
    return this.signedIn ? { ...DEMO_USER } : null;
  }

  async signIn(): Promise<User> {
    this.signedIn = true;
    return { ...DEMO_USER };
  }

  async signOut(): Promise<void> {
    this.signedIn = false;
  }

  // ---------- settings ----------

  async getSettings(): Promise<Settings> {
    return clone(this.state.settings);
  }

  async saveSettings(patch: Partial<Settings>): Promise<void> {
    if (patch.bank_checkpoint_id != null) this.movementOrThrow(patch.bank_checkpoint_id);
    const s = this.state.settings;
    if (patch.base_income !== undefined) s.base_income = r2(patch.base_income);
    if (patch.savings_default !== undefined) s.savings_default = r2(patch.savings_default);
    if (patch.bank_checkpoint_id !== undefined) s.bank_checkpoint_id = patch.bank_checkpoint_id;
    this.persist();
  }

  // ---------- categorías ----------

  async listCategories(): Promise<Category[]> {
    return clone(this.state.categories).sort(bySortThenName);
  }

  async saveCategory(input: CategoryInput): Promise<string> {
    const existing = input.id ? this.state.categories.find((c) => c.id === input.id) : undefined;
    const month_id = input.month_id !== undefined ? input.month_id : (existing?.month_id ?? null);
    if (month_id !== null) this.monthOrThrow(month_id);
    const row: Category = {
      id: input.id ?? this.newId(),
      name: input.name.trim(),
      grp: input.grp,
      budget: r2(input.budget),
      pool: input.pool?.trim() || null,
      external: input.external,
      sort: input.sort,
      active: input.active,
      month_id,
    };
    upsert(this.state.categories, row);
    this.persist();
    return row.id;
  }

  async deleteCategory(id: string): Promise<void> {
    if (this.state.movements.some((m) => m.category_id === id)) {
      throw new Error('La categoría tiene movimientos: desactívala en vez de borrarla.');
    }
    const recurringIds = new Set(
      this.state.recurring.filter((r) => r.category_id === id).map((r) => r.id),
    );
    this.state.categories = this.state.categories.filter((c) => c.id !== id);
    this.state.month_budgets = this.state.month_budgets.filter((b) => b.category_id !== id);
    this.removeRecurring(recurringIds);
    for (const d of this.state.debts) if (d.category_id === id) d.category_id = null;
    this.persist();
  }

  // ---------- recurrentes ----------

  async listRecurring(): Promise<Recurring[]> {
    return clone(this.state.recurring).sort((a, b) => a.sort - b.sort);
  }

  async saveRecurring(input: RecurringInput): Promise<string> {
    this.categoryOrThrow(input.category_id);
    const row: Recurring = {
      id: input.id ?? this.newId(),
      category_id: input.category_id,
      concept: input.concept.trim(),
      amount: r2(input.amount),
      installments: input.installments,
      start_ym: input.start_ym,
      initial_status: input.initial_status,
      jar_group: input.jar_group?.trim() || null,
      deferred: input.deferred,
      initial_balance: r2(input.initial_balance),
      active: input.active,
      sort: input.sort,
    };
    upsert(this.state.recurring, row);
    this.persist();
    return row.id;
  }

  async deleteRecurring(id: string): Promise<void> {
    this.removeRecurring(new Set([id]));
    this.persist();
  }

  async isEmpty(): Promise<boolean> {
    return this.state.categories.length === 0;
  }

  async seedFromExcel(): Promise<void> {
    if (this.state.categories.length > 0) {
      throw new Error(
        'Ya hay categorías: la configuración del Excel solo se carga la primera vez.',
      );
    }
    const idByKey = new Map<string, string>();
    for (const { key, ...c } of SEED_CATEGORIES) {
      const id = this.newId();
      idByKey.set(key, id);
      this.state.categories.push({ ...c, id, active: true, month_id: null });
    }
    for (const { cat, ...r } of SEED_RECURRING) {
      const category_id = idByKey.get(cat);
      if (!category_id) throw new Error(`Recurrente sin categoría en el seed: ${cat}`);
      this.state.recurring.push({ ...r, id: this.newId(), category_id, active: true });
    }
    this.state.settings.base_income = SEED_SETTINGS.base_income;
    this.state.settings.savings_default = SEED_SETTINGS.savings_default;
    this.persist();
  }

  // ---------- meses ----------

  async listMonths(): Promise<Month[]> {
    return clone(this.state.months).sort((a, b) => b.ym - a.ym);
  }

  async getMonth(ym: number): Promise<Month | null> {
    const month = this.state.months.find((m) => m.ym === ym);
    return month ? clone(month) : null;
  }

  async previewNewMonth(ym: number): Promise<MonthPreview> {
    const prev = previousMonth(this.state.months, ym);
    const previousResto = prev
      ? (prev.snapshot ?? this.buildMonthData(prev).summary).real.resto
      : 0;
    const plan = planNewMonth({
      ym,
      settings: this.state.settings,
      categories: this.state.categories,
      recurring: this.state.recurring,
      previousResto,
      debts: this.state.debts,
      debtPayments: this.state.debt_payments,
    });
    return { prev: prev ? clone(prev) : null, plan };
  }

  async openMonth(ym: number, overrides: MonthOverrides = {}): Promise<Month> {
    if (this.state.months.some((m) => m.ym === ym)) {
      throw new Error(`${ymLabel(ym)} ya está abierto.`);
    }
    const { plan } = await this.previewNewMonth(ym);
    const month: Month = { ...applyOverrides(plan.month, overrides), id: this.newId() };
    // Todo se prepara antes de tocar el estado, así que la operación es atómica.
    const budgets = plan.budgets.map((b) => ({ ...b, month_id: month.id }));
    const movements = plan.movements.map((m): Movement => {
      const created_at = this.timestamp();
      return {
        ...m,
        id: this.newId(),
        month_id: month.id,
        sort: 0,
        pay_group: null,
        covers_movement_id: null,
        extra_jar_id: null,
        offsets_movement_id: null,
        created_at,
        cleared_at: m.status === 'cobrado' ? created_at : null,
      };
    });
    this.state.months.push(month);
    this.state.month_budgets.push(...budgets);
    this.state.movements.push(...movements);
    // Cuotas de huchas que pagan una deuda (spec 07 §9.2), como open_month de la 0012.
    for (const u of openMonthPaymentUpdates(plan.movements)) {
      const p = this.state.debt_payments.find((x) => x.id === u.id && x.status === 'pendiente');
      if (p) Object.assign(p, { amount: u.amount, status: u.status });
    }
    this.persist();
    return clone(month);
  }

  async saveMonth(id: string, patch: MonthPatch): Promise<void> {
    const month = this.monthOrThrow(id);
    // Como el check months_snapshot_closed de la 0020.
    if (month.snapshot && patch.closed === false) {
      throw new Error('Los datos del mes están borrados: no se puede reabrir.');
    }
    if (patch.base_income !== undefined) month.base_income = r2(patch.base_income);
    if (patch.savings !== undefined) month.savings = r2(patch.savings);
    if (patch.carry_over !== undefined) month.carry_over = r2(patch.carry_over);
    if (patch.closed !== undefined) month.closed = patch.closed;
    if (patch.first_movement_id !== undefined) {
      if (patch.first_movement_id !== null) this.movementOrThrow(patch.first_movement_id);
      month.first_movement_id = patch.first_movement_id;
    }
    this.persist();
  }

  async deleteMonth(id: string): Promise<void> {
    this.state.months = this.state.months.filter((m) => m.id !== id);
    this.state.month_budgets = this.state.month_budgets.filter((b) => b.month_id !== id);
    this.removeMovements((m) => m.month_id === id);
    // Las categorías solo de ese mes se van con él (on delete cascade).
    const monthCategories = new Set(
      this.state.categories.filter((c) => c.month_id === id).map((c) => c.id),
    );
    this.state.categories = this.state.categories.filter((c) => !monthCategories.has(c.id));
    this.state.month_budgets = this.state.month_budgets.filter(
      (b) => !monthCategories.has(b.category_id),
    );
    this.persist();
  }

  async purgeMonth(id: string): Promise<void> {
    const month = this.monthOrThrow(id);
    const { movements, summary } = this.buildMonthData(month);
    const error = purgeError(month, movements, this.now());
    if (error) throw new Error(error);
    const { savings_default, bank_checkpoint_id } = this.state.settings;
    const plan = planPurge({
      month,
      movements,
      summary,
      savingsDefault: savings_default,
      checkpoint: this.state.movements.find((m) => m.id === bank_checkpoint_id) ?? null,
    });
    const deleted = new Set(plan.deletedMovementIds);
    this.removeMovements((m) => deleted.has(m.id));
    this.state.month_budgets = this.state.month_budgets.filter((b) => b.month_id !== id);
    this.state.categories = this.state.categories.filter(
      (c) => c.month_id !== id || this.state.movements.some((m) => m.category_id === c.id),
    );
    month.snapshot = plan.snapshot;
    this.persist();
  }

  async monthData(month: Month): Promise<MonthData> {
    return clone(this.buildMonthData(month));
  }

  async saveBudget(
    monthId: string,
    categoryId: string,
    patch: Partial<BudgetValues>,
  ): Promise<void> {
    this.monthOrThrow(monthId);
    this.categoryOrThrow(categoryId);
    let row = this.state.month_budgets.find(
      (b) => b.month_id === monthId && b.category_id === categoryId,
    );
    if (!row) {
      row = { month_id: monthId, category_id: categoryId, original: 0, prevision: 0 };
      this.state.month_budgets.push(row);
    }
    if (patch.original !== undefined) row.original = r2(patch.original);
    if (patch.prevision !== undefined) row.prevision = r2(patch.prevision);
    this.persist();
  }

  // ---------- movimientos y banco ----------

  async saveMovement(input: MovementInput): Promise<string> {
    this.monthOrThrow(input.month_id);
    this.categoryOrThrow(input.category_id);
    const existing = input.id ? this.state.movements.find((m) => m.id === input.id) : undefined;
    const debt_payment_id =
      input.debt_payment_id !== undefined
        ? input.debt_payment_id
        : (existing?.debt_payment_id ?? null);
    if (debt_payment_id && !this.state.debt_payments.some((p) => p.id === debt_payment_id)) {
      throw new Error(`No existe el abono ${debt_payment_id}.`);
    }
    const extra_jar_id =
      input.extra_jar_id !== undefined ? input.extra_jar_id : (existing?.extra_jar_id ?? null);
    if (extra_jar_id && !this.state.recurring.some((r) => r.id === extra_jar_id)) {
      throw new Error(`No existe la hucha ${extra_jar_id}.`);
    }
    // Ingreso I o ajuste J de una devolución (spec 07 §8.8): solo cambian el concepto y la fecha.
    if (existing && repayPieceOf(existing, this.state.debt_payments)) {
      const error = repayPieceEditError(existing, { ...input, amount: r2(input.amount) });
      if (error) throw new Error(error);
    }
    // Cambiar de mes (arrastrar al próximo) cuenta como cambiar de categoría.
    const sameCategory =
      existing !== undefined &&
      existing.category_id === input.category_id &&
      existing.month_id === input.month_id;
    // Gasto pagado por otra(s) persona(s): no puede bajar de la suma de sus partes ni pasar a
    // ingreso (spec 07 §8 y §8.6).
    const covers = existing ? coversOf(this.state.movements, existing.id) : [];
    const cover = covers.length > 0;
    if (cover) {
      const share = covers.reduce((sum, k) => r2(sum + coverShare(k)), 0);
      const error = coverAmountError(input.amount, share, covers.length);
      if (error) throw new Error(error);
    }
    const created_at = existing?.created_at ?? this.timestamp();
    const row: Movement = {
      id: input.id ?? this.newId(),
      month_id: input.month_id,
      category_id: input.category_id,
      date: input.date,
      amount: r2(input.amount),
      concept: input.concept.trim(),
      status: input.status,
      recurring_id: input.recurring_id,
      debt_payment_id,
      // Nuevo o cambia de categoría o de mes: al final de la suya y sin grupo. Si no, conserva ambos.
      // Con compensación conserva el grupo aunque cambie de categoría: se van juntos.
      sort: sameCategory
        ? existing.sort
        : nextMovementSort(this.state.movements, input.month_id, input.category_id),
      pay_group: sameCategory || cover ? (existing?.pay_group ?? null) : null,
      covers_movement_id: existing?.covers_movement_id ?? null,
      extra_jar_id,
      offsets_movement_id: existing?.offsets_movement_id ?? null,
      created_at,
      cleared_at: clearedAt(input.status, existing, () =>
        existing ? this.timestamp() : created_at,
      ),
    };
    upsert(this.state.movements, row);
    for (const k of covers) {
      // Las compensaciones siguen al gasto (como el trigger de la 0010); la fecha, solo mientras
      // son internas: una ya cobrada («Me lo ha pagado», 0019) conserva la del pago.
      k.month_id = row.month_id;
      if (k.status === 'interno') k.date = row.date;
      if (!sameCategory) {
        k.category_id = row.category_id;
        k.sort = row.sort;
        k.pay_group = row.pay_group;
      }
    }
    await this.syncDebtPayment(row);
    this.persist();
    return row.id;
  }

  async deleteMovement(id: string): Promise<void> {
    const movement = this.state.movements.find((m) => m.id === id);
    if (movement?.offsets_movement_id) throw new Error(REPAY_OFFSET_DELETE_ERROR);
    if (movement) {
      const covers = coversOf(this.state.movements, movement.id);
      const lock = coversLockError(covers, this.state.debt_payments, this.state.debts, null);
      if (lock) throw new Error(lock);
    }
    this.removeMovements((m) => m.id === id);
    this.persist();
  }

  async setMovementCovers(movementId: string, input: readonly CoverInput[]): Promise<void> {
    const expense = this.movementOrThrow(movementId);
    const existing = coversOf(this.state.movements, expense.id);
    // Las partes ya pagadas («Me lo ha pagado», spec 07 §8.8) no se quitan ni cambian.
    const lock = coversLockError(existing, this.state.debt_payments, this.state.debts, input);
    if (lock) throw new Error(lock);
    if (input.length === 0) {
      if (existing.length === 0) return;
      const ids = existing.map((k) => k.id);
      const group = groupAfterUncover(this.state.movements, expense, ids);
      this.removeMovements((m) => ids.includes(m.id));
      expense.pay_group = group;
      this.persist();
      return;
    }
    const wanted = input.map((c) => ({
      ...c,
      debt: this.state.debts.find((d) => d.id === c.debt_id),
    }));
    const error = coversError(expense, wanted, this.recurringById());
    if (error !== null) throw new Error(error);
    const month = this.monthOrThrow(expense.month_id);
    const paymentOf = (k: Movement) =>
      this.state.debt_payments.find((p) => p.id === k.debt_payment_id);

    // Todo se prepara antes de tocar el estado. Las compensaciones se emparejan por deuda.
    const kept = new Map<string, Movement>();
    for (const k of existing) {
      const debtId = paymentOf(k)?.debt_id;
      if (debtId && !kept.has(debtId) && wanted.some((c) => c.debt_id === debtId)) {
        kept.set(debtId, k);
      }
    }
    const dropped = new Set(
      existing.filter((k) => ![...kept.values()].includes(k)).map((k) => k.id),
    );
    const taken = this.state.movements
      .filter(
        (m) =>
          m.id !== expense.id &&
          !existing.some((k) => k.id === m.id) &&
          m.month_id === expense.month_id &&
          m.category_id === expense.category_id,
      )
      .flatMap((m) => payGroupOf(m) ?? []);
    const group =
      payGroupOf(expense) ??
      coverGroupName(
        expense.concept,
        wanted.flatMap((c) => c.debt ?? []),
        taken,
      );

    this.removeMovements((m) => dropped.has(m.id));
    let created = false;
    for (const c of wanted) {
      const debt = c.debt;
      if (!debt) continue;
      const amount = r2(-c.amount) + 0;
      const k = kept.get(debt.id);
      const payment = k ? paymentOf(k) : undefined;
      if (k && payment) {
        // Cambiar la parte: el grupo se queda como esté.
        Object.assign(payment, { ym: month.ym, amount, concept: expense.concept });
        Object.assign(k, { amount, concept: coverConcept(debt) });
      } else {
        const paymentId = this.newId();
        this.state.debt_payments.push({
          id: paymentId,
          debt_id: debt.id,
          ym: month.ym,
          amount,
          status: 'pagado',
          concept: expense.concept,
        });
        this.state.movements.push({
          id: this.newId(),
          month_id: expense.month_id,
          category_id: expense.category_id,
          date: expense.date,
          amount,
          concept: coverConcept(debt),
          status: 'interno',
          recurring_id: null,
          debt_payment_id: paymentId,
          sort: expense.sort,
          pay_group: group,
          covers_movement_id: expense.id,
          extra_jar_id: null,
          offsets_movement_id: null,
          created_at: this.timestamp(),
          cleared_at: null,
        });
        created = true;
      }
      debt.closed = false;
    }
    // Con compensaciones nuevas, el gasto entra en su grupo; si no, se queda como esté.
    if (created) expense.pay_group = group;
    this.persist();
  }

  async reorderMovements(ids: string[]): Promise<void> {
    const position = new Map(ids.map((id, i) => [id, i]));
    for (const m of this.state.movements) {
      const sort = position.get(m.id);
      if (sort !== undefined) m.sort = sort;
    }
    this.persist();
  }

  async setPayGroup(ids: string[], name: string | null): Promise<void> {
    const pay_group = name?.trim() || null;
    const wanted = new Set(ids);
    for (const m of this.state.movements) {
      if (wanted.has(m.id)) m.pay_group = pay_group;
    }
    this.persist();
  }

  async listPending(): Promise<Movement[]> {
    const ymById = new Map(this.state.months.map((m) => [m.id, m.ym]));
    return clone(
      this.state.movements
        .filter((m) => m.status === 'previsto')
        .sort(
          (a, b) =>
            (ymById.get(a.month_id) ?? 0) - (ymById.get(b.month_id) ?? 0) ||
            byDateThenCreated(a, b),
        ),
    );
  }

  async getMovement(id: string): Promise<Movement | null> {
    const found = this.state.movements.find((m) => m.id === id);
    return found ? clone(found) : null;
  }

  async listCleared(opts: ListClearedOptions = {}): Promise<Movement[]> {
    const { after, limit } = opts;
    const rows = this.state.movements
      .filter((m) => m.status === 'cobrado' && (after === undefined || clearedKey(m) > after))
      .sort((a, b) => clearedKey(b).localeCompare(clearedKey(a)));
    return clone(limit === undefined ? rows : rows.slice(0, limit));
  }

  async setCheckpoint(id: string | null): Promise<void> {
    await this.saveSettings({ bank_checkpoint_id: id });
  }

  async listConcepts(): Promise<string[]> {
    return uniqueConcepts(this.state.movements);
  }

  // ---------- atrasos ----------

  async listDebts(): Promise<Debt[]> {
    return clone(this.state.debts).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
  }

  async saveDebt(input: DebtInput): Promise<string> {
    if (input.category_id !== null) this.categoryOrThrow(input.category_id);
    const existing = input.id ? this.state.debts.find((d) => d.id === input.id) : undefined;
    const recurring_id = existing?.recurring_id ?? null;
    if (recurring_id && input.category_id !== null) {
      throw new Error('Una deuda que se paga con una hucha no tiene categoría en el Mes.');
    }
    const row: Debt = {
      id: input.id ?? this.newId(),
      name: input.name.trim(),
      direction: input.direction,
      total: r2(input.total),
      category_id: input.category_id,
      recurring_id,
      note: input.note.trim(),
      closed: input.closed,
      sort: input.sort,
    };
    upsert(this.state.debts, row);
    this.persist();
    return row.id;
  }

  async deleteDebt(id: string): Promise<void> {
    // Borrar la deuda no borra nada de los meses: sus compensaciones (pago por otra persona) se
    // quedan como movimientos normales, sin enlace (trigger de la 0015).
    const own = new Set(this.state.debt_payments.filter((p) => p.debt_id === id).map((p) => p.id));
    for (const m of this.state.movements) {
      if (m.covers_movement_id !== null && own.has(m.debt_payment_id ?? '')) {
        m.covers_movement_id = null;
      }
    }
    this.state.debts = this.state.debts.filter((d) => d.id !== id);
    this.removeDebtPayments((p) => p.debt_id === id);
    this.persist();
  }

  async listDebtPayments(): Promise<DebtPayment[]> {
    // sort es estable: dentro del mismo mes se conserva el orden de creación.
    return clone(this.state.debt_payments).sort((a, b) => a.ym - b.ym);
  }

  async saveDebtPayment(input: DebtPaymentInput): Promise<string> {
    if (!this.state.debts.some((d) => d.id === input.debt_id)) {
      throw new Error(`No existe la deuda ${input.debt_id}.`);
    }
    const existing = input.id ? this.state.debt_payments.find((p) => p.id === input.id) : undefined;
    const repays = input.repays_payment_id ?? existing?.repays_payment_id ?? null;
    const row: DebtPayment = {
      id: input.id ?? this.newId(),
      debt_id: input.debt_id,
      ym: input.ym,
      amount: r2(input.amount),
      status: input.status,
      concept: input.concept.trim(),
      ...(repays ? { repays_payment_id: repays } : {}),
    };
    upsert(this.state.debt_payments, row);
    this.persist();
    return row.id;
  }

  async deleteDebtPayment(id: string): Promise<void> {
    const payment = this.state.debt_payments.find((p) => p.id === id);
    if (payment?.repays_payment_id) {
      throw new Error('Es la devolución de una parte: usa «Deshacer».');
    }
    if (payment && isRepaid(this.state.debt_payments, payment.id)) {
      throw new Error(repaidLockError(this.state.debts.find((d) => d.id === payment.debt_id)));
    }
    this.removeDebtPayments((p) => p.id === id);
    this.persist();
  }

  async listDebtMovements(): Promise<Movement[]> {
    return clone(this.state.movements.filter((m) => m.debt_payment_id !== null));
  }

  async repayCover(paymentId: string, date: string, categoryId: string | null): Promise<void> {
    const payment = this.state.debt_payments.find((p) => p.id === paymentId);
    const cover = this.state.movements.find(
      (m) => m.debt_payment_id === paymentId && m.covers_movement_id !== null,
    );
    const target = this.state.months.find(
      (m) => m.ym === Number(date.slice(0, 7).replace('-', '')),
    );
    const takenGroups = this.state.movements
      .filter((m) => m.month_id === target?.id && m.category_id === categoryId)
      .flatMap((m) => payGroupOf(m) ?? []);
    const result = planRepay({
      cover,
      payment,
      debt: this.state.debts.find((d) => d.id === payment?.debt_id),
      payments: this.state.debt_payments,
      months: this.state.months,
      categories: this.state.categories,
      date,
      categoryId,
      takenGroups,
    });
    if (!result.ok) throw new Error(result.error);
    const { plan } = result;
    const repaymentId = this.newId();
    this.state.debt_payments.push({ id: repaymentId, ...plan.repayment });
    if (plan.kind === 'same') {
      const k = this.movementOrThrow(plan.coverId);
      Object.assign(k, { status: 'cobrado', date: plan.date, cleared_at: this.timestamp() });
    } else {
      const sort = nextMovementSort(this.state.movements, plan.month_id, plan.category_id);
      const base = {
        month_id: plan.month_id,
        category_id: plan.category_id,
        date: plan.date,
        recurring_id: null,
        pay_group: plan.group,
        covers_movement_id: null,
        extra_jar_id: null,
      };
      const incomeId = this.newId();
      const created_at = this.timestamp();
      this.state.movements.push(
        {
          ...base,
          id: incomeId,
          ...plan.income,
          status: 'cobrado',
          debt_payment_id: repaymentId,
          offsets_movement_id: null,
          sort,
          created_at,
          cleared_at: created_at,
        },
        {
          ...base,
          id: this.newId(),
          ...plan.offset,
          status: 'interno',
          debt_payment_id: null,
          offsets_movement_id: incomeId,
          sort: sort + 1,
          created_at: this.timestamp(),
          cleared_at: null,
        },
      );
    }
    this.persist();
  }

  async undoRepayCover(paymentId: string): Promise<void> {
    const result = planUndoRepay(
      paymentId,
      this.state.debt_payments,
      this.state.movements,
      this.state.months,
    );
    if (!result.ok) throw new Error(result.error);
    const { plan } = result;
    if (plan.kind === 'same') {
      const k = this.movementOrThrow(plan.coverId);
      const expense = this.state.movements.find((m) => m.id === plan.expenseId);
      Object.assign(k, { status: 'interno', date: expense?.date ?? k.date, cleared_at: null });
    } else if (plan.incomeId) {
      // Con I se van J (cascada) y R (trigger de la 0019).
      this.removeMovements((m) => m.id === plan.incomeId);
    }
    this.removeDebtPayments((p) => p.id === plan.repaymentId);
    this.persist();
  }

  async replanDebtPayment(id: string, paidAmount: number, mode: ReplanMode): Promise<void> {
    // replan() falla antes de tocar el estado si el abono no existe: la operación es atómica.
    const result = replan(this.state.debt_payments, id, paidAmount, mode);
    const updated = new Map(result.updated.map((p) => [p.id, p]));
    const deleted = new Set(result.deletedIds);
    // Los previstos enlazados siguen a su abono (como la RPC apply_debt_replan de 0007).
    this.removeMovements((m) => m.status === 'previsto' && deleted.has(m.debt_payment_id ?? ''));
    this.removeDebtPayments((p) => deleted.has(p.id));
    this.state.debt_payments = [
      ...this.state.debt_payments.map((p) => updated.get(p.id) ?? p),
      ...result.created.map((p) => ({ ...p, id: this.newId() })),
    ];
    for (const m of this.state.movements) {
      const p = m.debt_payment_id ? updated.get(m.debt_payment_id) : undefined;
      const debt = p && this.state.debts.find((d) => d.id === p.debt_id);
      if (p && debt && m.status === 'previsto' && p.status === 'pendiente') {
        m.amount = debtMovementAmount(debt.direction, p.amount);
      }
    }
    this.persist();
  }

  async listRecurringMovements(recurringId: string): Promise<Movement[]> {
    return clone(this.state.movements.filter((m) => m.recurring_id === recurringId));
  }

  async listJarMovements(): Promise<JarBalanceMovement[]> {
    const ymById = new Map(this.state.months.map((m) => [m.id, m.ym]));
    const own = this.state.movements.flatMap((m) => {
      const ym = ymById.get(m.month_id);
      const jar = m.recurring_id !== null || m.extra_jar_id !== null;
      return jar && ym !== undefined ? [{ ...m, ym }] : [];
    });
    return clone([...own, ...snapshotJarMovements(this.state.months)]);
  }

  async linkDebtJar(debtId: string, recurringId: string, firstYm: number): Promise<void> {
    const debt = this.state.debts.find((d) => d.id === debtId);
    if (!debt) throw new Error(`No existe la deuda ${debtId}.`);
    const jar = this.state.recurring.find((r) => r.id === recurringId);
    const error = jarLinkError(debt, jar, this.state.debts);
    if (error !== null || !jar) throw new Error(error ?? 'Elige una hucha activa con cuotas.');
    const startError = purgedJarStartError(this.state.months, firstYm);
    if (startError) throw new Error(startError);
    // Todo se calcula antes de tocar el estado, así que la operación es atómica.
    const plan = planJarLink({
      debt,
      payments: this.state.debt_payments,
      jar,
      movements: this.state.movements,
      months: this.state.months,
      firstYm,
      newId: this.newId,
    });
    const deletedMovements = new Set(plan.deletedMovementIds);
    this.removeMovements((m) => deletedMovements.has(m.id));
    const deletedPayments = new Set(plan.deletedPaymentIds);
    this.removeDebtPayments((p) => deletedPayments.has(p.id));
    this.state.debt_payments.push(...plan.created);
    const links = new Map(plan.links.map((l) => [l.movement_id, l.payment_id]));
    for (const m of this.state.movements) {
      const paymentId = links.get(m.id);
      if (paymentId) m.debt_payment_id = paymentId;
    }
    debt.recurring_id = jar.id;
    debt.category_id = null;
    this.persist();
  }

  async unlinkDebtJar(debtId: string): Promise<void> {
    const debt = this.state.debts.find((d) => d.id === debtId);
    if (!debt) throw new Error(`No existe la deuda ${debtId}.`);
    const unlink = new Set(
      jarUnlinkMovementIds(debt, this.state.debt_payments, this.state.movements),
    );
    for (const m of this.state.movements) if (unlink.has(m.id)) m.debt_payment_id = null;
    debt.recurring_id = null;
    this.persist();
  }

  // ---------- histórico y copia ----------

  async history(): Promise<HistoryEntry[]> {
    const s = this.state;
    return clone(buildHistory(s.months, s.categories, s.month_budgets, s.movements));
  }

  async exportAll(): Promise<BackupJson> {
    return { version: 1, exported_at: this.now().toISOString(), ...clone(this.state) };
  }

  // ---------- internos ----------

  private buildMonthData(month: Month): MonthData {
    return buildMonthData(
      month,
      this.state.categories,
      this.state.month_budgets.filter((b) => b.month_id === month.id),
      this.state.movements.filter((m) => m.month_id === month.id),
    );
  }

  /** Aplica `debtSyncFor` al abono enlazado a un movimiento recién guardado. */
  private async syncDebtPayment(m: Movement): Promise<void> {
    const payment = this.state.debt_payments.find((p) => p.id === m.debt_payment_id);
    const debt = payment && this.state.debts.find((d) => d.id === payment.debt_id);
    const sync = debtSyncFor(m, payment, debt);
    if (!payment) return;
    if (sync.kind === 'amount') payment.amount = sync.amount;
    else if (sync.kind === 'paid') payment.status = 'pagado';
    else if (sync.kind === 'overpaid') await this.replanDebtPayment(payment.id, sync.paid, 'extra');
  }

  /**
   * Borra abonos y deja sus movimientos sin `debt_payment_id` (on delete set null), salvo las
   * compensaciones de pagos por otra persona, que se borran (trigger de la 0010).
   */
  private removeDebtPayments(predicate: (p: DebtPayment) => boolean): void {
    const removed = new Set(this.state.debt_payments.filter(predicate).map((p) => p.id));
    // Borrar A borra su devolución R (on delete cascade, 0019).
    for (const p of this.state.debt_payments) {
      if (p.repays_payment_id && removed.has(p.repays_payment_id)) removed.add(p.id);
    }
    if (removed.size === 0) return;
    this.state.debt_payments = this.state.debt_payments.filter((p) => !removed.has(p.id));
    this.removeMovements(
      (m) => m.covers_movement_id !== null && removed.has(m.debt_payment_id ?? ''),
    );
    for (const m of this.state.movements) {
      if (m.debt_payment_id && removed.has(m.debt_payment_id)) m.debt_payment_id = null;
    }
  }

  /** Borra recurrentes y deja sus movimientos y deudas sin `recurring_id` (on delete set null). */
  private removeRecurring(ids: ReadonlySet<string>): void {
    if (ids.size === 0) return;
    this.state.recurring = this.state.recurring.filter((r) => !ids.has(r.id));
    for (const m of this.state.movements) {
      if (m.recurring_id && ids.has(m.recurring_id)) m.recurring_id = null;
      // Y las aportaciones extra se quedan sin hucha (on delete set null, 0014).
      if (m.extra_jar_id && ids.has(m.extra_jar_id)) m.extra_jar_id = null;
    }
    // La deuda que pagaba se queda sin hucha (on delete set null, 0012).
    for (const d of this.state.debts) {
      if (d.recurring_id && ids.has(d.recurring_id)) d.recurring_id = null;
    }
  }

  /**
   * Borra movimientos y limpia el marcador del banco y el primer gasto del mes si apuntaban
   * a uno (on delete set null). Con un gasto se van su compensación (on delete cascade) y el
   * abono de esta (trigger de la 0010).
   */
  private removeMovements(predicate: (m: Movement) => boolean): void {
    const removed = new Set(this.state.movements.filter(predicate).map((m) => m.id));
    // En cascada: las compensaciones K de un gasto y el ajuste J de un ingreso I (0010 y 0019).
    for (const m of this.state.movements) {
      if (m.covers_movement_id && removed.has(m.covers_movement_id)) removed.add(m.id);
    }
    for (const m of this.state.movements) {
      if (m.offsets_movement_id && removed.has(m.offsets_movement_id)) removed.add(m.id);
    }
    // Y por trigger, el abono A de cada K y la devolución R de cada I.
    const repayments = new Set(
      this.state.debt_payments.filter((p) => p.repays_payment_id).map((p) => p.id),
    );
    const payments = new Set(
      this.state.movements.flatMap((m) =>
        removed.has(m.id) &&
        m.debt_payment_id &&
        (m.covers_movement_id || repayments.has(m.debt_payment_id))
          ? [m.debt_payment_id]
          : [],
      ),
    );
    this.state.movements = this.state.movements.filter((m) => !removed.has(m.id));
    if (payments.size > 0) this.removeDebtPayments((p) => payments.has(p.id));
    const checkpoint = this.state.settings.bank_checkpoint_id;
    if (checkpoint && removed.has(checkpoint)) this.state.settings.bank_checkpoint_id = null;
    for (const month of this.state.months) {
      if (month.first_movement_id && removed.has(month.first_movement_id)) {
        month.first_movement_id = null;
      }
    }
  }

  private recurringById(): Map<string, Recurring> {
    return new Map(this.state.recurring.map((r) => [r.id, r]));
  }

  private monthOrThrow(id: string): Month {
    const month = this.state.months.find((m) => m.id === id);
    if (!month) throw new Error(`No existe el mes ${id}.`);
    return month;
  }

  private categoryOrThrow(id: string): Category {
    const category = this.state.categories.find((c) => c.id === id);
    if (!category) throw new Error(`No existe la categoría ${id}.`);
    return category;
  }

  private movementOrThrow(id: string): Movement {
    const movement = this.state.movements.find((m) => m.id === id);
    if (!movement) throw new Error(`No existe el movimiento ${id}.`);
    return movement;
  }

  /** ISO estrictamente creciente, para que `created_at` ordene aunque se creen dos en el mismo ms. */
  private timestamp(): string {
    const t = Math.max(this.now().getTime(), this.lastTimestamp + 1);
    this.lastTimestamp = t;
    return new Date(t).toISOString();
  }

  private load(): State {
    const raw = this.readStorage();
    if (!raw) return emptyState();
    try {
      const parsed = JSON.parse(raw) as Partial<State>;
      const state = { ...emptyState(), ...parsed };
      // Datos del modo demo guardados antes de la migración 0004: campos nuevos con su valor por defecto.
      state.months = state.months.map((m) => ({
        ...m,
        first_movement_id: m.first_movement_id ?? null,
      }));
      // Y antes de la 0005.
      state.categories = state.categories.map((c) => ({ ...c, month_id: c.month_id ?? null }));
      state.movements = state.movements.map((old) => {
        const m: Movement & { validated?: unknown } = {
          ...old,
          debt_payment_id: old.debt_payment_id ?? null,
          // Y antes de la 0008.
          sort: old.sort ?? 0,
          // Y antes de la 0009.
          pay_group: old.pay_group ?? null,
          // Y antes de la 0010.
          covers_movement_id: old.covers_movement_id ?? null,
          // Y antes de la 0014.
          extra_jar_id: old.extra_jar_id ?? null,
          // Y antes de la 0019.
          offsets_movement_id: old.offsets_movement_id ?? null,
          // Y antes de la 0017: como el relleno de la migración.
          cleared_at:
            old.cleared_at !== undefined
              ? old.cleared_at
              : old.status === 'cobrado'
                ? backfillClearedAt(old.created_at, old.date)
                : null,
        };
        // La marca de «Validar» (0011) ya no se guarda: las validaciones no son persistentes.
        delete m.validated;
        return m;
      });
      // Y antes de la 0012.
      state.debts = state.debts.map((d) => ({ ...d, recurring_id: d.recurring_id ?? null }));
      state.recurring = state.recurring.map((r) => ({
        ...r,
        initial_status: r.initial_status ?? 'previsto',
        jar_group: r.jar_group ?? null,
        // Y antes de la 0006.
        deferred: r.deferred ?? false,
        // Y antes de la 0013.
        initial_balance: r.initial_balance ?? 0,
      }));
      this.lastTimestamp = Math.max(
        0,
        ...state.movements.map((m) => Date.parse(m.created_at) || 0),
      );
      return state;
    } catch {
      return emptyState();
    }
  }

  private readStorage(): string | null {
    try {
      return this.storage?.getItem(this.storageKey) ?? null;
    } catch {
      return null;
    }
  }

  private persist(): void {
    try {
      this.storage?.setItem(this.storageKey, JSON.stringify(this.state));
    } catch {
      // Sin almacenamiento (modo privado, cuota llena…): el modo demo sigue en memoria.
    }
  }
}

function upsert<T extends { id: string }>(rows: T[], row: T): void {
  const i = rows.findIndex((r) => r.id === row.id);
  if (i >= 0) rows[i] = row;
  else rows.push(row);
}
