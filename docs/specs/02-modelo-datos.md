# 02 · Modelo de datos

SQL completo: `supabase/migrations/0001_init.sql`. Todas las tablas llevan `user_id uuid default auth.uid()` y una política RLS `own_rows` (`user_id = auth.uid()`). Además, el rol `authenticated` necesita permisos explícitos de tabla (`select, insert, update, delete`), porque los proyectos nuevos de Supabase no los conceden por defecto: están en `supabase/migrations/0003_grant_authenticated.sql`. **Toda tabla nueva** debe incluir su `grant … to authenticated` en su migración. `anon` no tiene permisos.

| Tabla | Clave | Campos principales | Notas |
|---|---|---|---|
| `settings` | `user_id` | `base_income`, `savings_default`, `bank_checkpoint_id` | Una fila por usuario. Se crea al primer acceso. |
| `categories` | `id` | `name`, `grp` (`fijo`/`opcional`), `budget`, `pool`, `external`, `sort`, `active`, `month_id` (solo para ese mes; FK `on delete cascade`, migración 0005) | No se borra si tiene movimientos: se desactiva. Las de un mes no se desactivan: se borran si no tienen movimientos. |
| `recurring` | `id` | `category_id`, `concept`, `amount`, `installments`, `start_ym`, `initial_status` (estado al nacer, por defecto `previsto`), `jar_group` (superhucha), `active`, `sort` | Los cambios de importe y estado solo afectan a los meses que se abran después. La superhucha se ve también en los meses ya abiertos. |
| `months` | `id` | `ym` (único por usuario), `base_income`, `savings`, `carry_over`, `closed`, `first_movement_id` (primer gasto, FK `on delete set null`) | |
| `month_budgets` | (`month_id`, `category_id`) | `original`, `prevision` | Si falta la fila de una categoría (creada a mitad de mes), se trata como 0/0 y se crea al editarla. |
| `movements` | `id` | `month_id`, `category_id`, `date`, `amount`, `concept`, `status` (`previsto`/`cobrado`/`interno`), `recurring_id`, `created_at` | Positivo = gasto. Negativo = ingreso. |

## Reglas
- Al borrar un mes se borran en cascada sus `month_budgets`, `movements` y categorías del mes. Hay que pedir confirmación en la UI. Por eso la FK `movements.category_id` es `no action` (se comprueba al final de la sentencia) y no `restrict`.
- Al borrar un movimiento que era el marcador del banco, `settings.bank_checkpoint_id` pasa a `null` (FK `on delete set null`).
- Las categorías que se muestran en un mes son las activas más las inactivas que tengan presupuesto o movimientos en ese mes, sin contar las que son de otro mes (`month_id` distinto).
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
  monthData(month): Promise<{ categories; budgets; movements; summary }>;
  saveBudget(monthId, categoryId, patch): Promise<void>;
  // movimientos y banco
  saveMovement(m): Promise<string>; deleteMovement(id): Promise<void>;
  getMovement(id): Promise<Movement | null>;
  listPending(): Promise<Movement[]>; setCheckpoint(id | null): Promise<void>;
  listCleared({ after?, limit? }?): Promise<Movement[]>; // cobrados, created_at más reciente primero (spec 04)
  listConcepts(): Promise<string[]>;           // autocompletar: sin repetidos, el más reciente primero
  // histórico y copia
  history(): Promise<{ month; summary }[]>;   // carga en bloque, no N+1
  exportAll(): Promise<BackupJson>;
}
```
`openMonth` inserta mes, presupuestos y movimientos de forma atómica.

- **Supabase:** función RPC `open_month(p_month, p_budgets, p_movements)` de `supabase/migrations/0002_open_month_rpc.sql`. La app calcula el plan con `domain/planNewMonth` (las correcciones de la vista previa ya aplicadas) y la función solo lo inserta en una transacción. Es `security invoker`, así que RLS aplica y `user_id` sale de `auth.uid()`. Si el mes ya existe, falla con `23505`. A los movimientos les da un `created_at` creciente (1 µs cada uno) para conservar el orden de la plantilla.
- **MemoryRepo:** prepara todas las filas antes de tocar el estado.
