-- 0012 · Deuda pagada con una hucha (spec 07 §9).
--
-- Una deuda 'debo' (p. ej. el préstamo de César) se va pagando con una hucha: un recurrente con
-- N cuotas. Cada cuota de la hucha es un abono de la deuda.
-- (La spec la llamaba 0010, pero la 0010 ya estaba aplicada: las migraciones no se editan.)
--
-- 1. debts.recurring_id → recurring(id) on delete set null. Una hucha paga como mucho una deuda
--    (índice único parcial) y, mientras la paga, la deuda no tiene categoría en el Mes (check).
-- 2. open_month: misma firma; inserta igual que en la 0006 y además, para cada cuota de hucha
--    enlazada a un abono pendiente, pone en el abono el importe de la cuota y lo pasa a 'pagado'
--    si la cuota nace 'cobrado' o 'interno'.
-- 3. link_debt_jar(...): enlaza deuda y hucha en una sola transacción. La app calcula el plan
--    (domain/planJarLink: abonos que se sustituyen, abonos nuevos con su id y cuotas que se
--    enlazan) y la función lo aplica, tras volver a validar lo básico.
-- 4. unlink_debt_jar(...): la deuda se queda sin hucha y sus cuotas previstas pierden el enlace.
--
-- Todo es security invoker: RLS aplica, así que solo se ven y tocan las filas del usuario.
-- Se puede ejecutar varias veces sin romper nada.

-- ---------- 1. Columna ----------
alter table public.debts
  add column if not exists recurring_id uuid references public.recurring(id) on delete set null;

create unique index if not exists debts_recurring_unique
  on public.debts (user_id, recurring_id)
  where recurring_id is not null;

alter table public.debts drop constraint if exists debts_jar_or_category;
alter table public.debts
  add constraint debts_jar_or_category check (recurring_id is null or category_id is null);

-- ---------- 2. open_month con las cuotas de huchas enlazadas ----------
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

  -- Cuotas de huchas que pagan una deuda (spec 07 §9.2). Los previstos "(abono)" no llevan
  -- recurring_id y no se tocan.
  update public.debt_payments p
     set amount = abs(q.amount),
         status = case when q.status in ('cobrado', 'interno') then 'pagado' else 'pendiente' end
    from (
      select nullif(x->>'debt_payment_id', '')::uuid as payment_id,
             (x->>'amount')::numeric as amount,
             coalesce(x->>'status', 'previsto') as status
        from jsonb_array_elements(coalesce(p_movements, '[]'::jsonb)) as x
       where nullif(x->>'recurring_id', '') is not null
         and nullif(x->>'debt_payment_id', '') is not null
    ) as q
   where p.id = q.payment_id
     and p.status = 'pendiente';

  return m;
end;
$$;

revoke all on function public.open_month(jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.open_month(jsonb, jsonb, jsonb) to authenticated;

-- ---------- 3. Enlazar deuda y hucha ----------
create or replace function public.link_debt_jar(
  p_debt      uuid,   -- la deuda (debo)
  p_recurring uuid,   -- la hucha
  p_deleted   jsonb,  -- [id, ...] abonos pendientes que se sustituyen
  p_created   jsonb,  -- [{ id, ym, amount, status, concept }] abonos nuevos
  p_links     jsonb   -- [{ movement_id, payment_id }] cuotas de meses que ya existen
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  d public.debts%rowtype;
  r public.recurring%rowtype;
begin
  if auth.uid() is null then
    raise exception 'No hay sesión iniciada' using errcode = '42501';
  end if;

  select * into d from public.debts where id = p_debt;
  if not found or d.direction <> 'debo' then
    raise exception 'Solo se puede pagar con una hucha lo que debes.' using errcode = '22023';
  end if;
  select * into r from public.recurring where id = p_recurring;
  if not found or not r.active or r.installments is null or r.deferred then
    raise exception 'Elige una hucha activa con cuotas.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.debts where recurring_id = p_recurring and id <> p_debt
  ) then
    raise exception 'Esa hucha ya paga otra deuda.' using errcode = '22023';
  end if;

  -- 1. La deuda pasa a pagarse con la hucha y se queda sin categoría.
  update public.debts set recurring_id = p_recurring, category_id = null where id = p_debt;

  -- 2. Pendientes que se sustituyen, con sus previstos "(abono)". Las cuotas de una hucha nunca
  --    se borran: la FK (on delete set null) las deja sin enlace.
  delete from public.movements
   where status = 'previsto'
     and recurring_id is null
     and covers_movement_id is null
     and debt_payment_id in (
       select x::uuid from jsonb_array_elements_text(coalesce(p_deleted, '[]'::jsonb)) as x
     );
  delete from public.debt_payments
   where debt_id = p_debt
     and status = 'pendiente'
     and id in (
       select x::uuid from jsonb_array_elements_text(coalesce(p_deleted, '[]'::jsonb)) as x
     );

  -- 3. Abonos nuevos (los ids vienen del cliente para poder enlazar las cuotas).
  insert into public.debt_payments (id, debt_id, ym, amount, status, concept)
  select (c->>'id')::uuid,
         p_debt,
         (c->>'ym')::int,
         (c->>'amount')::numeric,
         coalesce(c->>'status', 'pendiente'),
         coalesce(c->>'concept', '')
    from jsonb_array_elements(coalesce(p_created, '[]'::jsonb)) as c;

  -- 4. Cuotas de la hucha en meses que ya existen.
  update public.movements m
     set debt_payment_id = (l->>'payment_id')::uuid
    from jsonb_array_elements(coalesce(p_links, '[]'::jsonb)) as l
   where m.id = (l->>'movement_id')::uuid
     and m.recurring_id = p_recurring;
end;
$$;

revoke all on function public.link_debt_jar(uuid, uuid, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.link_debt_jar(uuid, uuid, jsonb, jsonb, jsonb) to authenticated;

-- ---------- 4. Dejar de pagar con la hucha ----------
create or replace function public.unlink_debt_jar(p_debt uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  d public.debts%rowtype;
begin
  if auth.uid() is null then
    raise exception 'No hay sesión iniciada' using errcode = '42501';
  end if;

  select * into d from public.debts where id = p_debt;
  if not found or d.recurring_id is null then
    return;
  end if;

  -- Las cuotas previstas pierden el enlace; las cobradas e internas conservan el suyo.
  update public.movements
     set debt_payment_id = null
   where status = 'previsto'
     and recurring_id = d.recurring_id
     and debt_payment_id in (select id from public.debt_payments where debt_id = p_debt);

  update public.debts set recurring_id = null where id = p_debt;
end;
$$;

revoke all on function public.unlink_debt_jar(uuid) from public, anon;
grant execute on function public.unlink_debt_jar(uuid) to authenticated;
