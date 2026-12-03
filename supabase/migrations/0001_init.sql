-- =====================================================================
-- Cuentas · esquema de base de datos para Supabase (Postgres)
-- Pega todo este fichero en Supabase → SQL Editor → New query → Run.
-- Se puede ejecutar más de una vez sin romper nada.
-- =====================================================================

-- ---------- Configuración general (una fila por usuario) ----------
create table if not exists public.settings (
  user_id            uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  base_income        numeric(12,2) not null default 0,   -- "Base" (U90)
  savings_default    numeric(12,2) not null default 0,   -- "Ahorro" por defecto (U89)
  bank_checkpoint_id uuid,                                -- último movimiento revisado en el banco (tu "morado")
  updated_at         timestamptz not null default now()
);

-- ---------- Categorías ----------
-- grp: 'fijo' u 'opcional'
-- budget: presupuesto mensual (bloque "Static PREV")
-- pool: categorías con el mismo texto comparten presupuesto (p.ej. Jueguitos + Javi otros)
-- external: se paga desde otra cuenta (Caja Rural) → se resta de lo que va a la cuenta principal
create table if not exists public.categories (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name       text not null,
  grp        text not null check (grp in ('fijo','opcional')),
  budget     numeric(12,2) not null default 0,
  pool       text,
  external   boolean not null default false,
  sort       int not null default 0,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- Gastos recurrentes (sustituyen a la plantilla "Default") ----------
-- installments + start_ym: para huchas o anualidades repartidas ("hucha vacuna (3/12)")
create table if not exists public.recurring (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  category_id  uuid not null references public.categories(id) on delete cascade,
  concept      text not null,
  amount       numeric(12,2) not null,
  installments int check (installments is null or installments > 0),
  start_ym     int,                 -- p.ej. 202601 = la cuota 1/N cae en enero 2026
  active       boolean not null default true,
  sort         int not null default 0,
  created_at   timestamptz not null default now()
);

-- ---------- Meses ----------
create table if not exists public.months (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  ym          int not null,                         -- 202612
  base_income numeric(12,2) not null default 0,
  savings     numeric(12,2) not null default 0,
  carry_over  numeric(12,2) not null default 0,     -- resto del mes anterior (+ sobró, − me pasé)
  closed      boolean not null default false,
  created_at  timestamptz not null default now(),
  unique (user_id, ym)
);

-- ---------- Presupuesto de cada categoría en cada mes ----------
-- original : presupuesto con el que se abrió el mes (bloque 117–133)
-- prevision: lo que de verdad esperas gastar, ajustable durante el mes (bloque 89–105)
create table if not exists public.month_budgets (
  month_id    uuid not null references public.months(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  original    numeric(12,2) not null default 0,
  prevision   numeric(12,2) not null default 0,
  primary key (month_id, category_id)
);

-- ---------- Movimientos ----------
-- amount > 0 gasto, amount < 0 ingreso / devolución
-- status: 'previsto' (naranja, cuenta como gastado) | 'cobrado' (ya está en el banco)
create table if not exists public.movements (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  month_id     uuid not null references public.months(id) on delete cascade,
  category_id  uuid not null references public.categories(id) on delete restrict,
  date         date not null default current_date,
  amount       numeric(12,2) not null,
  concept      text not null default '',
  status       text not null default 'cobrado' check (status in ('previsto','cobrado')),
  recurring_id uuid references public.recurring(id) on delete set null,
  created_at   timestamptz not null default now()
);

create index if not exists movements_month_idx on public.movements(month_id);
create index if not exists movements_user_status_idx on public.movements(user_id, status);
create index if not exists recurring_cat_idx on public.recurring(category_id);

-- El marcador del banco apunta a un movimiento; si se borra el movimiento, se limpia
do $$ begin
  alter table public.settings
    add constraint settings_checkpoint_fk foreign key (bank_checkpoint_id)
    references public.movements(id) on delete set null;
exception when duplicate_object then null; end $$;

-- ---------- Seguridad: cada usuario solo ve y toca sus filas ----------
do $$
declare t text;
begin
  foreach t in array array['settings','categories','recurring','months','month_budgets','movements'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists own_rows on public.%I', t);
    execute format(
      'create policy own_rows on public.%I for all to authenticated
         using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

