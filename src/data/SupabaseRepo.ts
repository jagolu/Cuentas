// Repositorio sobre Supabase (Postgres + Auth + RLS). Esquema: supabase/migrations/0001_init.sql.
// RLS filtra por usuario, así que las consultas no necesitan `user_id` (lo rellena `default auth.uid()`).
// Los cálculos se hacen igual que en MemoryRepo, con derive.ts.
import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import {
  SEED_CATEGORIES,
  SEED_RECURRING,
  SEED_SETTINGS,
  coverAmountError,
  coversError,
  coversLockError,
  coverShare,
  debtSyncFor,
  jarLinkError,
  nextMovementSort,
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
  isRepaid,
  repayPieceEditError,
  replan,
  snapshotJarMovements,
  uniqueConcepts,
  ymLabel,
} from '../domain';
import type {
  BudgetValues,
  CoverInput,
  Debt,
  DebtPayment,
  Month,
  Movement,
  JarBalanceMovement,
  ReplanMode,
  Settings,
} from '../domain';
import { buildHistory, buildMonthData, byDateThenCreated } from './derive';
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
import {
  coversArgs,
  jarLinkArgs,
  num,
  openMonthArgs,
  replanArgs,
  repayArgs,
  toBudget,
  toCategory,
  toDebt,
  toDebtPayment,
  toMonth,
  toMovement,
  toRecurring,
  toSettings,
} from './supabaseRows';
import type { Row } from './supabaseRows';

/** PostgREST devuelve como mucho 1000 filas por petición: las listas grandes se piden por páginas. */
const PAGE = 1000;

type Result<T> = { data: T; error: PostgrestError | null };

/** El error lleva el `code` de PostgREST (p. ej. 42703, columna inexistente). */
function check<T>({ data, error }: Result<T>): T {
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data;
}

/** Columna inexistente: falta una migración. */
const isMissingColumn = (e: unknown): boolean => (e as { code?: string } | null)?.code === '42703';

/** Resultado de una lista: sin error, `null` se trata como lista vacía. */
function list<T>(res: Result<T[] | null>): T[] {
  return check(res) ?? [];
}

/** Resultado de `.single()`: tiene que haber fila. */
function one<T>(res: Result<T | null>): T {
  const data = check(res);
  if (data == null) throw new Error('Supabase no devolvió la fila esperada.');
  return data;
}

/** Valores que se pueden escribir tal cual (sin `undefined`, importes redondeados). */
function defined<T extends object>(obj: T): Partial<T> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;
}

export class SupabaseRepo implements Repo {
  constructor(private readonly client: SupabaseClient) {}

  // ---------- auth ----------

  async currentUser(): Promise<User | null> {
    const { data, error } = await this.client.auth.getSession();
    if (error) throw new Error(error.message);
    const user = data.session?.user;
    return user ? { id: user.id, email: user.email ?? '' } : null;
  }

  async signIn(email: string, password: string): Promise<User> {
    const { data, error } = await this.client.auth.signInWithPassword({ email, password });
    if (error || !data.user) throw new Error('Email o contraseña incorrectos');
    return { id: data.user.id, email: data.user.email ?? email };
  }

  async signOut(): Promise<void> {
    const { error } = await this.client.auth.signOut();
    if (error) throw new Error(error.message);
  }

  // ---------- settings ----------

  /** La fila de settings se crea al primer acceso (spec 02). */
  async getSettings(): Promise<Settings> {
    const row = check(await this.client.from('settings').select('*').maybeSingle<Row>());
    if (row) return toSettings(row);
    const created = one(await this.client.from('settings').insert({}).select('*').single<Row>());
    return toSettings(created);
  }

  async saveSettings(patch: Partial<Settings>): Promise<void> {
    await this.getSettings();
    const values = defined({
      base_income: patch.base_income === undefined ? undefined : r2(patch.base_income),
      savings_default: patch.savings_default === undefined ? undefined : r2(patch.savings_default),
      bank_checkpoint_id: patch.bank_checkpoint_id,
    });
    check(
      await this.client
        .from('settings')
        .update({ ...values, updated_at: new Date().toISOString() })
        .eq('user_id', await this.userId()),
    );
  }

  // ---------- categorías ----------

  async listCategories() {
    const rows = list(
      await this.client.from('categories').select('*').order('sort').order('name').returns<Row[]>(),
    );
    return rows.map(toCategory);
  }

  async saveCategory(input: CategoryInput): Promise<string> {
    // Sin `month_id` (undefined) no se envía: al editar se conserva el que tuviera.
    const { id, ...rest } = input;
    const values = {
      ...rest,
      name: rest.name.trim(),
      budget: r2(rest.budget),
      pool: rest.pool?.trim() || null,
    };
    return this.insertOrUpdate('categories', id, values);
  }

  async deleteCategory(id: string): Promise<void> {
    const { count, error } = await this.client
      .from('movements')
      .select('id', { count: 'exact', head: true })
      .eq('category_id', id);
    if (error) throw new Error(error.message);
    if (count) throw new Error('La categoría tiene movimientos: desactívala en vez de borrarla.');
    // Sus recurrentes y presupuestos se borran en cascada.
    check(await this.client.from('categories').delete().eq('id', id));
  }

  // ---------- recurrentes ----------

  async listRecurring() {
    const rows = list(
      await this.client.from('recurring').select('*').order('sort').order('id').returns<Row[]>(),
    );
    return rows.map(toRecurring);
  }

  async saveRecurring(input: RecurringInput): Promise<string> {
    const { id, ...rest } = input;
    return this.insertOrUpdate('recurring', id, {
      ...rest,
      concept: rest.concept.trim(),
      amount: r2(rest.amount),
      initial_balance: r2(rest.initial_balance),
      jar_group: rest.jar_group?.trim() || null,
    });
  }

  async deleteRecurring(id: string): Promise<void> {
    // Los movimientos que generó se quedan con recurring_id = null (on delete set null).
    check(await this.client.from('recurring').delete().eq('id', id));
  }

  async isEmpty(): Promise<boolean> {
    const { count, error } = await this.client
      .from('categories')
      .select('id', { count: 'exact', head: true });
    if (error) throw new Error(error.message);
    return !count;
  }

  async seedFromExcel(): Promise<void> {
    if (!(await this.isEmpty())) {
      throw new Error(
        'Ya hay categorías: la configuración del Excel solo se carga la primera vez.',
      );
    }
    const inserted = list(
      await this.client
        .from('categories')
        .insert(
          SEED_CATEGORIES.map((c) => ({
            name: c.name,
            grp: c.grp,
            budget: c.budget,
            pool: c.pool,
            external: c.external,
            sort: c.sort,
            active: true,
          })),
        )
        .select('id, name')
        .returns<Row[]>(),
    );
    try {
      const idByName = new Map(inserted.map((r) => [String(r.name), String(r.id)]));
      const idByKey = new Map(SEED_CATEGORIES.map((c) => [c.key, idByName.get(c.name)]));
      const recurring = SEED_RECURRING.map(({ cat, ...r }) => {
        const category_id = idByKey.get(cat);
        if (!category_id) throw new Error(`Recurrente sin categoría en el seed: ${cat}`);
        return { ...r, category_id, active: true };
      });
      check(await this.client.from('recurring').insert(recurring));
      await this.saveSettings(SEED_SETTINGS);
    } catch (e) {
      // Deshacer: borrar las categorías borra en cascada los recurrentes ya insertados.
      await this.client
        .from('categories')
        .delete()
        .in(
          'id',
          inserted.map((r) => String(r.id)),
        );
      throw e;
    }
  }

  // ---------- meses ----------

  async listMonths(): Promise<Month[]> {
    const rows = list(
      await this.client
        .from('months')
        .select('*')
        .order('ym', { ascending: false })
        .returns<Row[]>(),
    );
    return rows.map(toMonth);
  }

  async getMonth(ym: number): Promise<Month | null> {
    const row = check(await this.client.from('months').select('*').eq('ym', ym).maybeSingle<Row>());
    return row ? toMonth(row) : null;
  }

  async previewNewMonth(ym: number): Promise<MonthPreview> {
    const [settings, categories, recurring, debts, debtPayments, prevRow] = await Promise.all([
      this.getSettings(),
      this.listCategories(),
      this.listRecurring(),
      this.listDebts(),
      this.listDebtPayments(),
      this.client
        .from('months')
        .select('*')
        .lt('ym', ym)
        .order('ym', { ascending: false })
        .limit(1)
        .maybeSingle<Row>()
        .then(check),
    ]);
    const prev = prevRow ? toMonth(prevRow) : null;
    const previousResto = prev
      ? (prev.snapshot ?? (await this.monthData(prev)).summary).real.resto
      : 0;
    const plan = planNewMonth({
      ym,
      settings,
      categories,
      recurring,
      previousResto,
      debts,
      debtPayments,
    });
    return { prev, plan };
  }

  async openMonth(ym: number, overrides: MonthOverrides = {}): Promise<Month> {
    if (await this.getMonth(ym)) throw new Error(`${ymLabel(ym)} ya está abierto.`);
    const { plan } = await this.previewNewMonth(ym);
    // RPC de la migración 0002: mes + presupuestos + movimientos en una sola transacción.
    const { data, error } = await this.client
      .rpc('open_month', openMonthArgs(plan, overrides))
      .single<Row>();
    if (error?.code === '23505') throw new Error(`${ymLabel(ym)} ya está abierto.`);
    if (error?.code === 'PGRST202') {
      throw new Error('Falta la función open_month: ejecuta la migración 0002 en Supabase.');
    }
    if (error || !data) throw new Error(error?.message ?? 'No se pudo abrir el mes.');
    return toMonth(data);
  }

  async saveMonth(id: string, patch: MonthPatch): Promise<void> {
    const values = defined({
      ...roundOverrides(patch),
      closed: patch.closed,
      first_movement_id: patch.first_movement_id,
    });
    check(await this.client.from('months').update(values).eq('id', id));
  }

  async deleteMonth(id: string): Promise<void> {
    // Presupuestos, movimientos y categorías del mes (0005) se borran en cascada; el marcador
    // del banco pasa a null.
    check(await this.client.from('months').delete().eq('id', id));
  }

  async purgeMonth(id: string): Promise<void> {
    const [months, settings] = await Promise.all([this.listMonths(), this.getSettings()]);
    const month = months.find((m) => m.id === id);
    if (!month) throw new Error(`No existe el mes ${id}.`);
    const [{ movements, summary }, checkpoint] = await Promise.all([
      this.monthData(month),
      settings.bank_checkpoint_id ? this.getMovement(settings.bank_checkpoint_id) : null,
    ]);
    const purgeErr = purgeError(month, movements);
    if (purgeErr) throw new Error(purgeErr);
    const plan = planPurge({
      month,
      movements,
      summary,
      savingsDefault: settings.savings_default,
      checkpoint,
    });
    // RPC de la migración 0020: guardar el resumen y borrar, en una sola transacción.
    const { error } = await this.client.rpc('purge_month', {
      p_month: id,
      p_snapshot: plan.snapshot,
      p_movements: plan.deletedMovementIds,
    });
    if (error?.code === 'PGRST202') {
      throw new Error('Falta la función purge_month: ejecuta la migración 0020 en Supabase.');
    }
    if (error) throw new Error(error.message);
  }

  async monthData(month: Month): Promise<MonthData> {
    const [categories, budgets, movements] = await Promise.all([
      this.listCategories(),
      this.selectAll('month_budgets', { month_id: month.id }),
      this.selectAll('movements', { month_id: month.id }),
    ]);
    return buildMonthData(month, categories, budgets.map(toBudget), movements.map(toMovement));
  }

  async saveBudget(
    monthId: string,
    categoryId: string,
    patch: Partial<BudgetValues>,
  ): Promise<void> {
    const values = defined({
      original: patch.original === undefined ? undefined : r2(patch.original),
      prevision: patch.prevision === undefined ? undefined : r2(patch.prevision),
    });
    // Upsert: si la fila no existía (categoría creada a mitad de mes), lo que no venga queda en 0.
    check(
      await this.client
        .from('month_budgets')
        .upsert(
          { month_id: monthId, category_id: categoryId, ...values },
          { onConflict: 'month_id,category_id' },
        ),
    );
  }

  // ---------- movimientos y banco ----------

  async saveMovement(input: MovementInput): Promise<string> {
    // `cleared_at` lo pone el trigger de la 0017; si alguien pasa un Movement entero, no se envía.
    const { id, ...rest } = input as MovementInput & { cleared_at?: unknown };
    delete rest.cleared_at;
    // Nuevo o cambia de categoría o de mes: al final de la suya y sin grupo de pagos. Si no, `sort` y
    // `pay_group` no se envían y se conservan.
    const existing = id ? await this.getMovement(id) : null;
    // Ingreso I o ajuste J de una devolución (spec 07 §8.8): solo cambian el concepto y la fecha.
    if (existing && (await this.isRepayPiece(existing))) {
      const error = repayPieceEditError(existing, { ...input, amount: r2(input.amount) });
      if (error) throw new Error(error);
    }
    // Cambiar de mes (arrastrar al próximo) cuenta como cambiar de categoría.
    const sameCategory =
      existing !== null &&
      existing.category_id === input.category_id &&
      existing.month_id === input.month_id;
    // Gasto pagado por otra(s) persona(s): no puede bajar de la suma de sus partes ni pasar a
    // ingreso (spec 07 §8 y §8.6). Si cambia de categoría conserva su grupo; el trigger de la 0010
    // lleva las compensaciones detrás.
    const covers = existing ? await this.coversOf(existing.id) : [];
    const cover = covers.length > 0;
    if (cover) {
      const share = covers.reduce((sum, k) => r2(sum + coverShare(k)), 0);
      const error = coverAmountError(input.amount, share, covers.length);
      if (error) throw new Error(error);
    }
    const sort = sameCategory
      ? undefined
      : await this.nextMovementSort(input.month_id, input.category_id);
    const pay_group = sameCategory || cover ? undefined : null;
    // Sin `debt_payment_id` (undefined) no se envía: al editar se conserva el enlace.
    const savedId = await this.insertOrUpdate(
      'movements',
      id,
      defined({ ...rest, amount: r2(rest.amount), concept: rest.concept.trim(), sort, pay_group }),
    );
    if (input.debt_payment_id !== null) await this.syncDebtPayment(savedId);
    return savedId;
  }

  /** Aplica `debtSyncFor` al abono enlazado a un movimiento recién guardado. */
  private async syncDebtPayment(movementId: string): Promise<void> {
    const movement = await this.getMovement(movementId);
    if (!movement?.debt_payment_id) return;
    const paymentRow = check(
      await this.client
        .from('debt_payments')
        .select('*')
        .eq('id', movement.debt_payment_id)
        .maybeSingle<Row>(),
    );
    const payment = paymentRow ? toDebtPayment(paymentRow) : undefined;
    const debtRow = payment
      ? check(
          await this.client.from('debts').select('*').eq('id', payment.debt_id).maybeSingle<Row>(),
        )
      : null;
    const sync = debtSyncFor(movement, payment, debtRow ? toDebt(debtRow) : undefined);
    if (sync.kind === 'amount') {
      check(
        await this.client
          .from('debt_payments')
          .update({ amount: sync.amount })
          .eq('id', sync.paymentId),
      );
    } else if (sync.kind === 'paid') {
      check(
        await this.client
          .from('debt_payments')
          .update({ status: 'pagado' })
          .eq('id', sync.paymentId),
      );
    } else if (sync.kind === 'overpaid') {
      await this.replanDebtPayment(sync.paymentId, sync.paid, 'extra');
    }
  }

  async deleteMovement(id: string): Promise<void> {
    // «Me lo ha pagado» (spec 07 §8.8): el ajuste J no se borra solo y un gasto con partes ya
    // pagadas tampoco. Borrar el ingreso I es deshacerlo: J cae en cascada y el trigger de la 0019
    // borra su abono R.
    const movement = await this.getMovement(id);
    if (movement?.offsets_movement_id) throw new Error(REPAY_OFFSET_DELETE_ERROR);
    const covers = movement ? await this.coversOf(movement.id) : [];
    if (covers.length > 0) {
      const [payments, debts] = await Promise.all([this.listDebtPayments(), this.listDebts()]);
      const lock = coversLockError(covers, payments, debts, null);
      if (lock) throw new Error(lock);
    }
    // Si era el marcador del banco o el primer gasto del mes, las FK lo dejan a null. Si era un
    // gasto pagado por otra persona, su compensación cae en cascada y el trigger de la 0010
    // borra su abono.
    check(await this.client.from('movements').delete().eq('id', id));
  }

  async setMovementCovers(movementId: string, input: readonly CoverInput[]): Promise<void> {
    const expense = await this.getMovement(movementId);
    if (!expense) throw new Error(`No existe el movimiento ${movementId}.`);
    const linking = input.length > 0;
    const [siblingRows, debts, recurring] = await Promise.all([
      this.selectAll('movements', { month_id: expense.month_id, category_id: expense.category_id }),
      linking ? this.listDebts() : Promise.resolve([]),
      linking ? this.listRecurring() : Promise.resolve([]),
    ]);
    const siblings = siblingRows.map(toMovement);
    const existing = siblings.filter((m) => m.covers_movement_id === expense.id);
    if (!linking && existing.length === 0) return;
    // Las partes ya pagadas («Me lo ha pagado», spec 07 §8.8) no se quitan ni cambian.
    if (existing.length > 0) {
      const [payments, allDebts] = await Promise.all([
        this.listDebtPayments(),
        linking ? Promise.resolve(debts) : this.listDebts(),
      ]);
      const lock = coversLockError(existing, payments, allDebts, input);
      if (lock) throw new Error(lock);
    }
    const wanted = input.map((c) => ({ ...c, debt: debts.find((d) => d.id === c.debt_id) }));
    const error = coversError(expense, wanted, new Map(recurring.map((r) => [r.id, r])));
    if (error !== null) throw new Error(error);
    const covers = wanted.flatMap((c) => (c.debt ? [{ ...c, debt: c.debt }] : []));
    // RPC de la migración 0018: compensaciones, abonos y grupo en una sola transacción.
    const { error: rpcError } = await this.client.rpc(
      'set_movement_covers',
      coversArgs(expense, siblings, covers),
    );
    if (rpcError?.code === 'PGRST202') {
      throw new Error(
        'Falta la función set_movement_covers: ejecuta la migración 0018 en Supabase.',
      );
    }
    if (rpcError) throw new Error(rpcError.message);
  }

  /** Si es el ingreso I o el ajuste J de una devolución (spec 07 §8.8). */
  private async isRepayPiece(m: Movement): Promise<boolean> {
    if (m.offsets_movement_id) return true;
    if (!m.debt_payment_id) return false;
    const row = check(
      await this.client
        .from('debt_payments')
        .select('*')
        .eq('id', m.debt_payment_id)
        .maybeSingle<Row>(),
    );
    return row?.repays_payment_id != null;
  }

  /** Las compensaciones de un gasto. Antes de la migración 0010 no hay ninguna. */
  private async coversOf(movementId: string): Promise<Movement[]> {
    const { data, error } = await this.client
      .from('movements')
      .select('*')
      .eq('covers_movement_id', movementId)
      .returns<Row[]>();
    if (error?.code === '42703') return []; // columna inexistente: falta la 0010
    return (check({ data, error }) ?? []).map(toMovement);
  }

  async reorderMovements(ids: string[]): Promise<void> {
    // RPC de la migración 0008: todo el orden en una sola sentencia.
    check(await this.client.rpc('reorder_movements', { p_ids: ids }));
  }

  async setPayGroup(ids: string[], name: string | null): Promise<void> {
    if (ids.length === 0) return;
    // Columna de la migración 0009: un solo update para todos los ids.
    check(
      await this.client
        .from('movements')
        .update({ pay_group: name?.trim() || null })
        .in('id', ids),
    );
  }

  /** `domain/nextMovementSort` con el mayor `sort` de esa categoría en el mes. */
  private async nextMovementSort(monthId: string, categoryId: string): Promise<number> {
    const rows = list(
      await this.client
        .from('movements')
        .select('month_id, category_id, sort')
        .eq('month_id', monthId)
        .eq('category_id', categoryId)
        .order('sort', { ascending: false })
        .limit(1)
        .returns<Row[]>(),
    );
    return nextMovementSort(
      rows.map((r) => ({ month_id: monthId, category_id: categoryId, sort: num(r.sort) })),
      monthId,
      categoryId,
    );
  }

  async listPending(): Promise<Movement[]> {
    const [months, rows] = await Promise.all([
      this.listMonths(),
      this.selectAll('movements', { status: 'previsto' }),
    ]);
    const ymById = new Map(months.map((m) => [m.id, m.ym]));
    return rows
      .map(toMovement)
      .sort(
        (a, b) =>
          (ymById.get(a.month_id) ?? 0) - (ymById.get(b.month_id) ?? 0) || byDateThenCreated(a, b),
      );
  }

  async getMovement(id: string): Promise<Movement | null> {
    const row = check(
      await this.client.from('movements').select('*').eq('id', id).maybeSingle<Row>(),
    );
    return row ? toMovement(row) : null;
  }

  async listCleared(opts: ListClearedOptions = {}): Promise<Movement[]> {
    const { after, limit } = opts;
    const run = (column: 'cleared_at' | 'created_at') => {
      let query = this.client
        .from('movements')
        .select('*')
        .eq('status', 'cobrado')
        .order(column, { ascending: false });
      if (after !== undefined) query = query.gt(column, after);
      // Sin límite, PostgREST corta en 1000 filas: de sobra para lo apuntado tras el marcador.
      return query.limit(limit ?? PAGE).returns<Row[]>();
    };
    const result = await run('cleared_at');
    // Antes de la migración 0017 no hay momento de cobro: se usa `created_at`.
    if (result.error?.code === '42703') return list(await run('created_at')).map(toMovement);
    return list(result).map(toMovement);
  }

  async setCheckpoint(id: string | null): Promise<void> {
    await this.saveSettings({ bank_checkpoint_id: id });
  }

  async listConcepts(): Promise<string[]> {
    // Los 1.000 movimientos más recientes bastan para sugerir; se deduplica en el cliente.
    const rows = list(
      await this.client
        .from('movements')
        .select('concept, created_at')
        .order('created_at', { ascending: false })
        .limit(1000)
        .returns<Row[]>(),
    );
    return uniqueConcepts(
      rows.map((r) => ({ concept: String(r.concept ?? ''), created_at: String(r.created_at) })),
    );
  }

  // ---------- atrasos (migraciones 0006 y 0007) ----------

  async listDebts(): Promise<Debt[]> {
    const rows = list(
      await this.client.from('debts').select('*').order('sort').order('name').returns<Row[]>(),
    );
    return rows.map(toDebt);
  }

  async saveDebt(input: DebtInput): Promise<string> {
    // `recurring_id` no se envía (aunque venga en un `Debt` completo): solo lo cambian
    // linkDebtJar y unlinkDebtJar. El check de la 0012 impide hucha y categoría a la vez.
    const { id, name, direction, total, category_id, note, closed, sort } = input;
    try {
      return await this.insertOrUpdate('debts', id, {
        name: name.trim(),
        direction,
        total: r2(total),
        category_id,
        note: note.trim(),
        closed,
        sort,
      });
    } catch (e) {
      if (e instanceof Error && e.message.includes('debts_jar_or_category')) {
        throw new Error('Una deuda que se paga con una hucha no tiene categoría en el Mes.', {
          cause: e,
        });
      }
      throw e;
    }
  }

  async deleteDebt(id: string): Promise<void> {
    // Sus abonos se borran en cascada y los movimientos enlazados se quedan en sus meses con
    // debt_payment_id = null. Las compensaciones también: el trigger de la 0015 les quita antes
    // covers_movement_id para que el de la 0010 no las borre.
    check(await this.client.from('debts').delete().eq('id', id));
  }

  async listDebtPayments(): Promise<DebtPayment[]> {
    const rows = await this.selectAll('debt_payments');
    return rows
      .sort(
        (a, b) =>
          Number(a.ym) - Number(b.ym) || String(a.created_at).localeCompare(String(b.created_at)),
      )
      .map(toDebtPayment);
  }

  async saveDebtPayment(input: DebtPaymentInput): Promise<string> {
    const { id, ...rest } = input;
    return this.insertOrUpdate('debt_payments', id, {
      ...rest,
      amount: r2(rest.amount),
      concept: rest.concept.trim(),
    });
  }

  async deleteDebtPayment(id: string): Promise<void> {
    const payments = await this.listDebtPayments();
    const payment = payments.find((p) => p.id === id);
    if (payment?.repays_payment_id) {
      throw new Error('Es la devolución de una parte: usa «Deshacer».');
    }
    if (payment && isRepaid(payments, payment.id)) {
      throw new Error(
        repaidLockError((await this.listDebts()).find((d) => d.id === payment.debt_id)),
      );
    }
    check(await this.client.from('debt_payments').delete().eq('id', id));
  }

  async repayCover(paymentId: string, date: string, categoryId: string | null): Promise<void> {
    const [payments, debts, months, categories, coverRows] = await Promise.all([
      this.listDebtPayments(),
      this.listDebts(),
      this.listMonths(),
      this.listCategories(),
      this.selectAll('movements', { debt_payment_id: paymentId }, ['covers_movement_id']),
    ]);
    const payment = payments.find((p) => p.id === paymentId);
    const target = months.find((m) => m.ym === Number(date.slice(0, 7).replace('-', '')));
    const siblings =
      target && categoryId
        ? await this.selectAll('movements', { month_id: target.id, category_id: categoryId })
        : [];
    const result = planRepay({
      cover: coverRows.map(toMovement)[0],
      payment,
      debt: debts.find((d) => d.id === payment?.debt_id),
      payments,
      months,
      categories,
      date,
      categoryId,
      takenGroups: siblings.flatMap((r) => (r.pay_group ? [String(r.pay_group)] : [])),
    });
    if (!result.ok) throw new Error(result.error);
    // RPC de la migración 0019: todo en una sola transacción.
    const { error } = await this.client.rpc('repay_cover', repayArgs(paymentId, result.plan));
    if (error?.code === 'PGRST202') {
      throw new Error('Falta la función repay_cover: ejecuta la migración 0019 en Supabase.');
    }
    // Texto de la versión de la 0019, que no admitía fechas anteriores al mes del gasto.
    if (error?.message === 'La fecha tiene que caer en el mes del gasto.') {
      throw new Error('Para usar esta fecha, ejecuta antes la migración 0021 en Supabase.');
    }
    if (error) throw new Error(error.message);
  }

  async undoRepayCover(paymentId: string): Promise<void> {
    const [payments, movements, months] = await Promise.all([
      this.listDebtPayments(),
      this.listDebtMovements(),
      this.listMonths(),
    ]);
    const result = planUndoRepay(paymentId, payments, movements, months);
    if (!result.ok) throw new Error(result.error);
    const { error } = await this.client.rpc('undo_repay_cover', { p_payment: paymentId });
    if (error?.code === 'PGRST202') {
      throw new Error('Falta la función undo_repay_cover: ejecuta la migración 0019 en Supabase.');
    }
    if (error) throw new Error(error.message);
  }

  async listDebtMovements(): Promise<Movement[]> {
    const rows = await this.selectAll('movements', {}, ['debt_payment_id']);
    return rows.map(toMovement);
  }

  async replanDebtPayment(id: string, paidAmount: number, mode: ReplanMode): Promise<void> {
    const result = replan(await this.listDebtPayments(), id, paidAmount, mode);
    // RPC de la migración 0007: todos los cambios en una sola transacción.
    const { error } = await this.client.rpc('apply_debt_replan', replanArgs(result));
    if (error?.code === 'PGRST202') {
      throw new Error('Falta la función apply_debt_replan: ejecuta la migración 0007 en Supabase.');
    }
    if (error) throw new Error(error.message);
  }

  async listRecurringMovements(recurringId: string): Promise<Movement[]> {
    const rows = await this.selectAll('movements', { recurring_id: recurringId });
    return rows.map(toMovement);
  }

  async listJarMovements(): Promise<JarBalanceMovement[]> {
    const [months, quotas, extras] = await Promise.all([
      this.listMonths(),
      this.selectAll('movements', {}, ['recurring_id']),
      // Aportaciones extra (spec 07 §11): sin cuota, enlazadas con extra_jar_id. Sin la migración
      // 0014 no hay ninguna, y el saldo sigue saliendo con las cuotas.
      this.selectAll('movements', {}, ['extra_jar_id']).catch((e: unknown) => {
        if (isMissingColumn(e)) return [];
        throw e;
      }),
    ]);
    const ymById = new Map(months.map((m) => [m.id, m.ym]));
    const byId = new Map([...quotas, ...extras].map((r) => [String(r.id), r]));
    const own = [...byId.values()].map(toMovement).flatMap((m) => {
      const ym = ymById.get(m.month_id);
      return ym === undefined ? [] : [{ ...m, ym }];
    });
    return [...own, ...snapshotJarMovements(months)];
  }

  async linkDebtJar(debtId: string, recurringId: string, firstYm: number): Promise<void> {
    const [debts, recurring, payments, months, movements] = await Promise.all([
      this.listDebts(),
      this.listRecurring(),
      this.listDebtPayments(),
      this.listMonths(),
      this.listRecurringMovements(recurringId),
    ]);
    const debt = debts.find((d) => d.id === debtId);
    if (!debt) throw new Error(`No existe la deuda ${debtId}.`);
    const jar = recurring.find((r) => r.id === recurringId);
    const error = jarLinkError(debt, jar, debts);
    if (error !== null || !jar) throw new Error(error ?? 'Elige una hucha activa con cuotas.');
    const startError = purgedJarStartError(months, firstYm);
    if (startError) throw new Error(startError);
    // Los previstos "(abono)" de los pendientes que se sustituyen no son de la hucha: se buscan aparte.
    const debtMovements = await this.listDebtMovements();
    const plan = planJarLink({
      debt,
      payments,
      jar,
      movements: [...movements, ...debtMovements.filter((m) => m.recurring_id !== jar.id)],
      months,
      firstYm,
      newId: () => crypto.randomUUID(),
    });
    // RPC de la migración 0012: todo en una sola transacción.
    const { error: rpcError } = await this.client.rpc(
      'link_debt_jar',
      jarLinkArgs(debt, jar, plan),
    );
    if (rpcError?.code === 'PGRST202') {
      throw new Error('Falta la función link_debt_jar: ejecuta la migración 0012 en Supabase.');
    }
    if (rpcError) throw new Error(rpcError.message);
  }

  async unlinkDebtJar(debtId: string): Promise<void> {
    // RPC de la migración 0012: las cuotas previstas pierden el enlace y la deuda la hucha.
    const { error } = await this.client.rpc('unlink_debt_jar', { p_debt: debtId });
    if (error?.code === 'PGRST202') {
      throw new Error('Falta la función unlink_debt_jar: ejecuta la migración 0012 en Supabase.');
    }
    if (error) throw new Error(error.message);
  }

  // ---------- histórico y copia ----------

  async history(): Promise<HistoryEntry[]> {
    const { months, categories, month_budgets, movements } = await this.loadAll();
    return buildHistory(months, categories, month_budgets, movements);
  }

  async exportAll(): Promise<BackupJson> {
    const [settings, all, debts, debt_payments] = await Promise.all([
      this.getSettings(),
      this.loadAll(),
      this.listDebts(),
      this.listDebtPayments(),
    ]);
    return {
      version: 1,
      exported_at: new Date().toISOString(),
      settings,
      ...all,
      debts,
      debt_payments,
    };
  }

  // ---------- internos ----------

  /** Carga en bloque (unas pocas peticiones, no una por mes). */
  private async loadAll() {
    const [categories, recurring, months, budgets, movements] = await Promise.all([
      this.listCategories(),
      this.listRecurring(),
      this.listMonths(),
      this.selectAll('month_budgets'),
      this.selectAll('movements'),
    ]);
    return {
      categories,
      recurring,
      months,
      month_budgets: budgets.map(toBudget),
      movements: movements.map(toMovement),
    };
  }

  /**
   * Todas las filas de una tabla que cumplan `eq` (columna = valor), de 1000 en 1000.
   * Se ordena por la clave primaria para que la paginación sea estable.
   */
  private async selectAll(
    table: 'movements' | 'month_budgets' | 'debt_payments',
    eq: Record<string, string> = {},
    /** Columnas que no pueden ser nulas. */
    notNull: readonly string[] = [],
  ): Promise<Row[]> {
    const key = table === 'month_budgets' ? ['month_id', 'category_id'] : ['id'];
    const out: Row[] = [];
    for (let from = 0; ; from += PAGE) {
      let query = this.client.from(table).select('*');
      for (const [column, value] of Object.entries(eq)) query = query.eq(column, value);
      for (const column of notNull) query = query.not(column, 'is', null);
      for (const column of key) query = query.order(column);
      const page = list(await query.range(from, from + PAGE - 1).returns<Row[]>());
      out.push(...page);
      if (page.length < PAGE) return out;
    }
  }

  private async insertOrUpdate(
    table: string,
    id: string | undefined,
    values: object,
  ): Promise<string> {
    if (id) {
      check(await this.client.from(table).update(values).eq('id', id));
      return id;
    }
    const row = one(await this.client.from(table).insert(values).select('id').single<Row>());
    return String(row.id);
  }

  private async userId(): Promise<string> {
    const user = await this.currentUser();
    if (!user) throw new Error('No hay sesión iniciada.');
    return user.id;
  }
}

function roundOverrides(o: MonthOverrides): MonthOverrides {
  return defined({
    base_income: o.base_income === undefined ? undefined : r2(o.base_income),
    savings: o.savings === undefined ? undefined : r2(o.savings),
    carry_over: o.carry_over === undefined ? undefined : r2(o.carry_over),
  });
}
