-- 0006 · Atrasos: pagos aplazados y deudas (spec 07).
--
-- 1. recurring.deferred: "pago aplazado" (ya lo pagué y me lo devuelvo en cuotas). Solo tiene
--    sentido con installments.
-- 2. debts: dinero entre otra persona y yo. direction 'me_deben' (a mi favor) o 'debo' (en contra).
--    category_id es la categoría en la que entran sus abonos en el Mes (sin categoría, no entran).
-- 3. debt_payments: abonos de una deuda por mes, 'pendiente' / 'pagado' / 'perdonado'.
--    Un importe negativo aumenta la deuda (p. ej. un regalo).
-- 4. movements.debt_payment_id: une el movimiento del mes con su abono.
-- 5. open_month: misma firma que en 0002 (que no se edita), y ahora guarda también debt_payment_id.
--
-- Se puede ejecutar varias veces sin romper nada.

-- ---------- 1. Pagos aplazados ----------
alter table public.recurring add column if not exists deferred boolean not null default false;
alter table public.recurring drop constraint if exists recurring_deferred_check;
alter table public.recurring
  add constraint recurring_deferred_check check (not deferred or installments is not null);

-- ---------- 2. Deudas ----------
create table if not exists public.debts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name        text not null,
  direction   text not null check (direction in ('me_deben','debo')),
  total       numeric(12,2) not null default 0,
  category_id uuid references public.categories(id) on delete set null,
  note        text not null default '',
  closed      boolean not null default false,
  sort        int not null default 0,
  created_at  timestamptz not null default now()
);

-- ---------- 3. Abonos ----------
create table if not exists public.debt_payments (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  debt_id    uuid not null references public.debts(id) on delete cascade,
  ym         int not null,                      -- 202612
  amount     numeric(12,2) not null,
  status     text not null default 'pendiente' check (status in ('pendiente','pagado','perdonado')),
  concept    text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists debts_user_idx on public.debts(user_id);
create index if not exists debt_payments_debt_idx on public.debt_payments(debt_id);
create index if not exists debt_payments_user_ym_idx on public.debt_payments(user_id, ym);

-- ---------- 4. Movimiento ↔ abono ----------
alter table public.movements
  add column if not exists debt_payment_id uuid references public.debt_payments(id) on delete set null;
create index if not exists movements_debt_payment_idx on public.movements(debt_payment_id);

-- ---------- Seguridad: RLS y permisos (como 0001 y 0003) ----------
do $$
declare t text;
begin
  foreach t in array array['debts','debt_payments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists own_rows on public.%I', t);
    execute format(
      'create policy own_rows on public.%I for all to authenticated
         using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

grant select, insert, update, delete on public.debts, public.debt_payments to authenticated;

-- ---------- 5. open_month con debt_payment_id ----------
create or replace function public.open_month(
  p_month     jsonb,   -- { ym, base_income, savings, carry_over }
  p_budgets   jsonb,   -- [{ category_id, original, prevision }]
  p_movements jsonb    -- [{ category_id, date, amount, concept, status, recurring_id, debt_payment_id }]
)
returns public.months
language plpgsql
security invoker
set search_path = ''
as $$
declare
  m public.months;
begin
  if auth.uid() is null then
    raise exception 'No hay sesión iniciada' using errcode = '42501';
  end if;

  insert into public.months (ym, base_income, savings, carry_over, closed)
  values (
    (p_month->>'ym')::int,
    coalesce((p_month->>'base_income')::numeric, 0),
    coalesce((p_month->>'savings')::numeric, 0),
    coalesce((p_month->>'carry_over')::numeric, 0),
    false
  )
  returning * into m;

  insert into public.month_budgets (month_id, category_id, original, prevision)
  select m.id,
         (b->>'category_id')::uuid,
         coalesce((b->>'original')::numeric, 0),
         coalesce((b->>'prevision')::numeric, 0)
  from jsonb_array_elements(coalesce(p_budgets, '[]'::jsonb)) as b;

  -- created_at sube 1 µs por movimiento para conservar el orden de la plantilla.
  insert into public.movements
    (month_id, category_id, date, amount, concept, status, recurring_id, debt_payment_id, created_at)
  select m.id,
         (x->>'category_id')::uuid,
         (x->>'date')::date,
         (x->>'amount')::numeric,
         coalesce(x->>'concept', ''),
         coalesce(x->>'status', 'previsto'),
         nullif(x->>'recurring_id', '')::uuid,
         nullif(x->>'debt_payment_id', '')::uuid,
         now() + (n * interval '1 microsecond')
  from jsonb_array_elements(coalesce(p_movements, '[]'::jsonb)) with ordinality as t(x, n);

  return m;
end;
$$;

revoke all on function public.open_month(jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.open_month(jsonb, jsonb, jsonb) to authenticated;
