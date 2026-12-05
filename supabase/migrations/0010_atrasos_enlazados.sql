-- 0010 · Atrasos enlazados: pago por otra persona (spec 07 §8).
--
-- Un gasto G (importe > 0) que es, en todo o en parte, de alguien que me debe. Su parte X se anula
-- con una compensación K y se suma a la deuda con un abono A:
--   - K: movimiento interno de −X en el mismo mes, categoría y fecha que G, con
--        covers_movement_id = G y debt_payment_id = A. Va en el mismo grupo de pagos que G.
--   - A: abono de −X en la deuda (me_deben), 'pagado' desde el principio.
--
-- 1. movements.covers_movement_id → movements(id) on delete cascade: borrar G borra K.
-- 2. Triggers que mantienen G, K y A juntos:
--    - K sigue a G: misma fecha y, si G cambia de categoría, la nueva categoría, su sort y su grupo.
--    - Al borrar K (también en cascada desde G o desde su mes), se borra su abono A.
--    - Al borrar un abono (también en cascada al borrar la deuda), se borra su K. El gasto se queda.
-- 3. set_movement_cover(...): crea, cambia o quita el enlace en una sola transacción. La app
--    calcula los textos y el grupo (domain/cover.ts) y valida antes; la función vuelve a validar
--    lo básico.
--
-- Todo es security invoker: RLS aplica, así que solo se ven y tocan las filas del usuario.
-- Se puede ejecutar varias veces sin romper nada.

-- ---------- 1. Columna ----------
alter table public.movements
  add column if not exists covers_movement_id uuid references public.movements(id) on delete cascade;

alter table public.movements drop constraint if exists movements_covers_not_self;
alter table public.movements
  add constraint movements_covers_not_self check (covers_movement_id is distinct from id);

create index if not exists movements_covers_movement_id_idx
  on public.movements (covers_movement_id)
  where covers_movement_id is not null;

-- ---------- 2. Triggers ----------

-- K sigue a G (fecha y, si cambia de categoría, categoría, sort y grupo).
create or replace function public.movements_cover_follow()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.movements k
     set date        = new.date,
         month_id    = new.month_id,
         category_id = new.category_id,
         sort        = case when k.category_id <> new.category_id then new.sort else k.sort end,
         pay_group   = case when k.category_id <> new.category_id then new.pay_group else k.pay_group end
   where k.covers_movement_id = new.id;
  return null;
end;
$$;

drop trigger if exists movements_cover_follow on public.movements;
create trigger movements_cover_follow
  after update of date, month_id, category_id on public.movements
  for each row
  when (old.date is distinct from new.date
        or old.month_id is distinct from new.month_id
        or old.category_id is distinct from new.category_id)
  execute function public.movements_cover_follow();

-- Al borrar una compensación, se borra su abono.
create or replace function public.movements_cover_delete_payment()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if old.debt_payment_id is not null then
    delete from public.debt_payments where id = old.debt_payment_id;
  end if;
  return null;
end;
$$;

drop trigger if exists movements_cover_delete_payment on public.movements;
create trigger movements_cover_delete_payment
  after delete on public.movements
  for each row
  when (old.covers_movement_id is not null)
  execute function public.movements_cover_delete_payment();

-- Al borrar un abono, se borra su compensación. Según el orden en que corran los triggers, la FK
-- (on delete set null) puede haber dejado ya debt_payment_id a null: una compensación sin abono
-- no tiene sentido, así que también se borra.
create or replace function public.debt_payments_delete_cover()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from public.movements
   where covers_movement_id is not null
     and (debt_payment_id = old.id or debt_payment_id is null);
  return null;
end;
$$;

drop trigger if exists debt_payments_delete_cover on public.debt_payments;
create trigger debt_payments_delete_cover
  after delete on public.debt_payments
  for each row
  execute function public.debt_payments_delete_cover();

-- ---------- 3. Crear, cambiar o quitar el enlace ----------
create or replace function public.set_movement_cover(
  p_movement        uuid,     -- el gasto G
  p_debt            uuid,     -- la deuda (me_deben); null = quitar el enlace
  p_amount          numeric,  -- su parte X (> 0)
  p_concept         text,     -- concepto de K: "Carlos (su parte)"
  p_payment_concept text,     -- concepto de A: el de G
  p_group           text      -- grupo de G y K al crear; al quitar, el que le queda a G (o null)
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  g          public.movements%rowtype;
  k          public.movements%rowtype;
  d          public.debts%rowtype;
  v_ym       int;
  v_payment  uuid;
begin
  if auth.uid() is null then
    raise exception 'No hay sesión iniciada' using errcode = '42501';
  end if;

  select * into g from public.movements where id = p_movement;
  if not found then
    raise exception 'No existe el movimiento %', p_movement using errcode = 'P0002';
  end if;
  select * into k from public.movements where covers_movement_id = g.id limit 1;

  -- Quitar el enlace: borrar K (su trigger borra A).
  if p_debt is null then
    if k.id is not null then
      delete from public.movements where id = k.id;
      update public.movements set pay_group = nullif(btrim(p_group), '') where id = g.id;
    end if;
    return;
  end if;

  select * into d from public.debts where id = p_debt;
  if not found or d.direction <> 'me_deben' then
    raise exception 'Solo se puede enlazar a alguien que te debe.' using errcode = '22023';
  end if;
  if g.covers_movement_id is not null or g.debt_payment_id is not null or g.amount <= 0 then
    raise exception 'Solo un gasto se puede pagar por otra persona.' using errcode = '22023';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > g.amount then
    raise exception 'La parte tiene que ser mayor que 0 y no pasar del gasto.' using errcode = '22023';
  end if;

  select ym into v_ym from public.months where id = g.month_id;

  if k.id is not null and k.debt_payment_id is not null then
    -- Cambiar la parte o la deuda: el grupo se queda como esté.
    update public.debt_payments
       set debt_id = d.id, ym = v_ym, amount = -p_amount, concept = coalesce(p_payment_concept, '')
     where id = k.debt_payment_id;
    update public.movements
       set amount = -p_amount, concept = coalesce(p_concept, '')
     where id = k.id;
  else
    if k.id is not null then
      delete from public.movements where id = k.id;
    end if;
    insert into public.debt_payments (debt_id, ym, amount, status, concept)
    values (d.id, v_ym, -p_amount, 'pagado', coalesce(p_payment_concept, ''))
    returning id into v_payment;

    insert into public.movements (
      month_id, category_id, date, amount, concept, status,
      recurring_id, debt_payment_id, covers_movement_id, sort, pay_group
    )
    values (
      g.month_id, g.category_id, g.date, -p_amount, coalesce(p_concept, ''), 'interno',
      null, v_payment, g.id, g.sort, nullif(btrim(p_group), '')
    );

    update public.movements set pay_group = nullif(btrim(p_group), '') where id = g.id;
  end if;

  update public.debts set closed = false where id = d.id and closed;
end;
$$;

revoke all on function public.set_movement_cover(uuid, uuid, numeric, text, text, text)
  from public, anon;
grant execute on function public.set_movement_cover(uuid, uuid, numeric, text, text, text)
  to authenticated;
