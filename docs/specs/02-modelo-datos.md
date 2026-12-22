# 02 · Modelo de datos

SQL completo: `supabase/migrations/0001_init.sql` y las migraciones siguientes (0002 a 0020). Todas las tablas llevan `user_id uuid default auth.uid()` y una política RLS `own_rows` (`user_id = auth.uid()`). Además, el rol `authenticated` necesita permisos explícitos de tabla (`select, insert, update, delete`), porque los proyectos nuevos de Supabase no los conceden por defecto: están en `supabase/migrations/0003_grant_authenticated.sql`. **Toda tabla nueva** debe incluir su `grant … to authenticated` en su migración. `anon` no tiene permisos.

| Tabla | Clave | Campos principales | Notas |
|---|---|---|---|
| `settings` | `user_id` | `base_income`, `savings_default`, `bank_checkpoint_id` | Una fila por usuario. Se crea al primer acceso. |
| `categories` | `id` | `name`, `grp` (`fijo`/`opcional`), `budget`, `pool`, `external`, `sort`, `active`, `month_id` (solo para ese mes; FK `on delete cascade`, migración 0005) | No se borra si tiene movimientos: se desactiva. Las de un mes no se desactivan: se borran si no tienen movimientos. |
| `recurring` | `id` | `category_id`, `concept`, `amount`, `installments`, `start_ym`, `initial_status` (estado al nacer, por defecto `previsto`), `jar_group` (superhucha), `deferred` (pago aplazado, migración 0006; `check` que exige `installments`), `initial_balance` (saldo inicial de la hucha, spec 01 §7, migración 0013; `numeric(12,2) not null default 0`, `check (initial_balance >= 0)`), `active`, `sort` | Los cambios de importe y estado solo afectan a los meses que se abran después. La superhucha se ve también en los meses ya abiertos. |
| `months` | `id` | `ym` (único por usuario), `base_income`, `savings`, `carry_over`, `closed`, `first_movement_id` (primer gasto, FK `on delete set null`), `snapshot` (resumen guardado al borrar los datos del mes, migración 0020; null = conserva sus datos) | Con `snapshot`, siempre `closed`. |
| `month_budgets` | (`month_id`, `category_id`) | `original`, `prevision` | Si falta la fila de una categoría (creada a mitad de mes), se trata como 0/0 y se crea al editarla. |
| `movements` | `id` | `month_id`, `category_id`, `date`, `amount`, `concept`, `status` (`previsto`/`cobrado`/`interno`), `recurring_id`, `debt_payment_id` (abono enlazado, FK `on delete set null`, migración 0006), `sort` (orden dentro de su categoría en el mes, migración 0008; por defecto 0), `pay_group` (grupo de pagos del Mes, migración 0009; null = suelto, nunca en blanco), `covers_movement_id` (compensación de un pago por otra persona: id del gasto, FK `on delete cascade`, migración 0010), `extra_jar_id` (aportación extra a una hucha, FK `recurring` `on delete set null`, migración 0014), `offsets_movement_id` (ajuste J de una devolución en otro mes: id de su ingreso I, FK `on delete cascade`, migración 0019), `created_at`, `cleared_at` (momento en que pasó a `cobrado`, migración 0017; null si no está cobrado) | Positivo = gasto. Negativo = ingreso. |
| `debts` | `id` | `name`, `direction` (`me_deben`/`debo`), `total`, `category_id` (categoría en la que entran sus abonos en el Mes; nullable, FK `on delete set null`), `recurring_id` (hucha que la paga, spec 07 §9; FK `on delete set null`, migración 0012; única por usuario y nunca a la vez que `category_id`), `note`, `closed`, `sort`, `created_at` | Migración 0006 (spec 07 §4). Sin categoría, sus abonos no entran en el Mes; con hucha, entran como sus cuotas. |
| `debt_payments` | `id` | `debt_id` (FK `on delete cascade`), `ym`, `amount`, `status` (`pendiente`/`pagado`/`perdonado`), `concept`, `repays_payment_id` (devolución R de una parte: id del abono A que devuelve, FK `on delete cascade`, único, migración 0019), `created_at` | Abonos de una deuda. Un importe negativo aumenta la deuda. |

## Reglas
- Al borrar un mes se borran en cascada sus `month_budgets`, `movements` y categorías del mes. Hay que pedir confirmación en la UI. Por eso la FK `movements.category_id` es `no action` (se comprueba al final de la sentencia) y no `restrict`.
- Al borrar un movimiento que era el marcador del banco, `settings.bank_checkpoint_id` pasa a `null` (FK `on delete set null`). Lo mismo con `months.first_movement_id` si era el primer gasto del mes.
- Al borrar una deuda se borran en cascada sus abonos, y sus movimientos se quedan en sus meses sin enlace (`debt_payment_id` a `null`). Al borrar un abono, su movimiento también se queda sin enlace.
- **Pago por otra persona** (spec 07 §8, migración 0010): la compensación K de un gasto G tiene `covers_movement_id = G` y `debt_payment_id` = su abono A (−X, `pagado`). Borrar G borra K en cascada; borrar K (o su mes) borra A, y borrar A borra K, con triggers. Borrar la deuda no borra K: la deja como movimiento normal (`covers_movement_id` y `debt_payment_id` a null, trigger de la migración 0015). K sigue a G en fecha y categoría. Un gasto con compensación conserva su `pay_group` aunque cambie de categoría, y no puede pasar a ingreso ni bajar de su parte.
- **Deuda pagada con una hucha** (spec 07 §9, migración 0012): al abrir un mes, la cuota de la hucha lleva el `debt_payment_id` de su abono pendiente de ese mes; el abono toma el importe de la cuota y pasa a `pagado` si la cuota nace `cobrado` o `interno`. `saveDebt` no cambia `recurring_id` (solo `linkDebtJar` y `unlinkDebtJar`).
- Al guardar un movimiento con `debt_payment_id`, el Repo sincroniza su abono (spec 07 §5): si pasa a `cobrado` o `interno`, el abono pasa a `pagado` con `|amount|`; si es un previsto con otro importe, el abono pendiente toma ese importe.
- Las categorías que se muestran en un mes son las activas más las inactivas que tengan presupuesto o movimientos en ese mes, sin contar las que son de otro mes (`month_id` distinto).
- En el Mes, los movimientos de una categoría se ordenan por `sort`, después por fecha y después por `created_at`. Los que crea `open_month` nacen con 0 (orden de la plantilla); uno nuevo, o uno que cambia de categoría, toma el `sort` mayor de su categoría en ese mes + 1 y sale al final. Editarlo sin cambiar de categoría conserva su sitio. El orden vale solo para ese mes: no cambia el de los recurrentes.
- En el Mes, los movimientos de una categoría con el mismo `pay_group` (recortado, sin distinguir mayúsculas) se ven juntos en una línea azul (`domain/groupMonthMovements`). Es solo visual. Un movimiento nuevo, los que crea `open_month` y uno que cambia de categoría quedan con `pay_group` null; editarlo sin cambiar de categoría lo conserva.
- **Pago ya hecho enlazado** (spec 07 §11): un movimiento cobrado o interno puede pagar un abono pendiente (con `debt_payment_id`, sin cambios de esquema) o ser una aportación extra a una hucha (`extra_jar_id`, migración 0014). La aportación es solo un enlace: no cambia la cuota ni los cálculos.
- **Saldo de las huchas** (spec 01 §7, migración `0013_saldo_huchas.sql`): `recurring.initial_balance` se guarda con `saveRecurring`, sale en la copia JSON y el seed lo deja en 0. Al marcar una hucha como aplazada o al quitarle las cuotas se guarda 0. El saldo no se guarda: se calcula con `domain/jarBalance`.
- **Momento de cobro** (spec 04, migración `0017_momento_de_cobro.sql`): `movements.cleared_at` lo pone un trigger y la app no lo envía nunca. Al crear un movimiento ya cobrado vale su `created_at`; al pasar a `cobrado` vale `now()`; si sigue cobrado se conserva (editar importe o fecha no lo mueve), y si deja de estarlo pasa a null. Los cobrados que ya existían se rellenaron con el más tardío entre `created_at` y el inicio del día de su fecha (UTC). Sin la migración, la app usa `created_at`.
- «Validar» del Mes no se guarda: la columna `movements.validated` de la 0011 se quitó en la 0016. Lo validado solo vive mientras está abierta la lista.
- Importes en `numeric(12,2)`. Supabase los devuelve como `number` o `string`, así que hay que normalizarlos siempre con `Number()`.

## Interfaz del repositorio (`src/data/Repo.ts`)
Implementación Supabase + implementación **en memoria** (para tests y "modo demo" sin configuración).

```ts
interface Repo {
  // auth
  currentUser(): Promise<User | null>; signIn(email, password): Promise<User>; signOut(): Promise<void>;
  // settings
  getSettings(): Promise<Settings>; saveSettings(patch): Promise<void>;
  // configuración
  listCategories(): Promise<Category[]>; saveCategory(c): Promise<string>; deleteCategory(id): Promise<void>;
  listRecurring(): Promise<Recurring[]>; saveRecurring(r): Promise<string>; deleteRecurring(id): Promise<void>;
  isEmpty(): Promise<boolean>; seedFromExcel(): Promise<void>;
  // meses
  listMonths(): Promise<Month[]>; getMonth(ym): Promise<Month | null>;
  previewNewMonth(ym): Promise<{ prev: Month | null; plan: MonthPlan }>;
  openMonth(ym, overrides?): Promise<Month>; saveMonth(id, patch): Promise<void>; deleteMonth(id): Promise<void>;
  purgeMonth(id): Promise<void>;               // borrar los datos de un mes cerrado y guardar su resumen (spec 08)
  monthData(month): Promise<{ categories; budgets; movements; summary }>;
  saveBudget(monthId, categoryId, patch): Promise<void>;
  // movimientos y banco
  saveMovement(m): Promise<string>; deleteMovement(id): Promise<void>;
  reorderMovements(ids): Promise<void>;        // orden del Mes: cada id toma su posición (sort 0, 1, 2…)
  setPayGroup(ids, name | null): Promise<void>; // grupo de pagos del Mes: agrupar, renombrar o soltar
  setMovementCovers(id, [{ debt_id, amount }, …]): Promise<void>; // pago por otra(s) persona(s) (spec 07 §8); [] = quitar
  getMovement(id): Promise<Movement | null>;
  listPending(): Promise<Movement[]>; setCheckpoint(id | null): Promise<void>;
  listCleared({ after?, limit? }?): Promise<Movement[]>; // cobrados, cleared_at más reciente primero; after = momento de cobro exclusivo (spec 04)
  listConcepts(): Promise<string[]>;           // autocompletar: sin repetidos, el más reciente primero
  // atrasos (spec 07)
  listDebts(): Promise<Debt[]>; saveDebt(d): Promise<string>; deleteDebt(id): Promise<void>;
  listDebtPayments(): Promise<DebtPayment[]>;            // todos, en una sola consulta, por mes
  saveDebtPayment(p): Promise<string>; deleteDebtPayment(id): Promise<void>;
  listDebtMovements(): Promise<Movement[]>;              // movimientos con debt_payment_id, de todos los meses
  replanDebtPayment(id, paidAmount, mode): Promise<void>; // aplica domain/replan de forma atómica
  listRecurringMovements(recurringId): Promise<Movement[]>; // cuotas de una hucha en todos los meses
  listJarMovements(): Promise<JarBalanceMovement[]>;               // movimientos con recurring_id o extra_jar_id de todos los meses, con el ym de su mes, en una sola consulta (saldo de las huchas, spec 01 §7)
  linkDebtJar(debtId, recurringId, firstYm): Promise<void>; // pagar con una hucha (domain/planJarLink), atómico
  unlinkDebtJar(debtId): Promise<void>;                     // dejar de pagar con la hucha
  // histórico y copia
  history(): Promise<{ month; summary }[]>;   // carga en bloque, no N+1
  exportAll(): Promise<BackupJson>;           // incluye debts y debt_payments
}
```
`openMonth` inserta mes, presupuestos y movimientos (recurrentes y abonos pendientes de ese mes) de forma atómica.

- **Supabase:** función RPC `open_month(p_month, p_budgets, p_movements)` de `supabase/migrations/0002_open_month_rpc.sql`, redefinida con la misma firma en `0006_atrasos.sql` para guardar también `debt_payment_id` y en `0012_deuda_con_hucha.sql` para poner al día los abonos de las cuotas de huchas. La app calcula el plan con `domain/planNewMonth` (las correcciones de la vista previa ya aplicadas) y la función solo lo inserta en una transacción. Es `security invoker`, así que RLS aplica y `user_id` sale de `auth.uid()`. Si el mes ya existe, falla con `23505`. A los movimientos les da un `created_at` creciente (1 µs cada uno) para conservar el orden de la plantilla.
- **Supabase, replanificar:** función RPC `apply_debt_replan(p_updated, p_created, p_deleted)` de `supabase/migrations/0007_apply_debt_replan.sql`. La app calcula los cambios con `domain/replan` y la función los aplica en una transacción. Los movimientos `previsto` enlazados siguen a su abono pendiente (importe nuevo con el signo de la deuda, o se borran si el abono desaparece); los cobrados e internos no se tocan.
- **Supabase, reordenar:** función RPC `reorder_movements(p_ids uuid[])` de `supabase/migrations/0008_orden_movimientos.sql`: una sola sentencia que da a cada id su posición en la lista. `security invoker`, así que RLS aplica.
- **Supabase, pago por otra persona:** función RPC `set_movement_covers(p_movement, p_covers, p_group)` de `supabase/migrations/0018_varias_personas.sql` (sustituye a `set_movement_cover` de la 0010, que ya no se usa). `p_covers` es una lista JSON con una entrada por persona (`debt`, `amount`, `concept`, `payment_concept`). La app valida y calcula los textos y el grupo (`domain/cover.ts`); la función empareja por deuda las compensaciones que ya había y crea, cambia o borra compensaciones y abonos en una transacción, y reabre las deudas saldadas.
- **Supabase, deuda pagada con una hucha:** funciones RPC `link_debt_jar(p_debt, p_recurring, p_deleted, p_created, p_links)` y `unlink_debt_jar(p_debt)` de `supabase/migrations/0012_deuda_con_hucha.sql`. La app valida y calcula el plan (`domain/jarLink.ts`, con los ids de los abonos nuevos generados en el cliente) y la función lo aplica en una transacción.
- **Supabase, borrar los datos de un mes:** función RPC `purge_month(p_month, p_snapshot, p_movements)` de `supabase/migrations/0020_borrar_datos_del_mes.sql` (spec 08). La app calcula el resumen y los movimientos que se borran (`domain/monthPurge.ts`); la función vuelve a validar y lo aplica en una transacción.
- **MemoryRepo:** prepara todas las filas antes de tocar el estado.
