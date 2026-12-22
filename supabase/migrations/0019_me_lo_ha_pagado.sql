-- 0019 · «Me lo ha pagado» (spec 07 §8.8).
--
-- La compensación K de un pago por otra persona ya cuenta su parte X como devuelta (interno cuenta
-- igual que cobrado). Cuando la persona paga de verdad, la parte se convierte en el pago real:
--   · Pago en el mismo mes que el gasto G: K pasa a 'cobrado' con la fecha del pago.
--   · Pago en un mes posterior: en ese mes se crean el ingreso I (−X, 'cobrado', enlazado a R) y el
--     ajuste J (+X, 'interno', offsets_movement_id = I), en la misma categoría y un grupo nuevo.
--     Suman 0: el mes del gasto no cambia y el del pago tampoco.
--   · En los dos casos, un abono R (+X, 'pagado') con repays_payment_id = A devuelve el abono A.
--
-- 1. debt_payments.repays_payment_id → debt_payments(id) on delete cascade (borrar A borra R),
--    único: una devolución por parte.
-- 2. movements.offsets_movement_id → movements(id) on delete cascade (borrar I borra J).
-- 3. Trigger movements_repay_delete_payment: al borrar I, se borra R.
-- 4. movements_cover_follow (0010): K solo toma la fecha de G mientras es 'interno' (cobrada,
--    conserva la fecha del pago). La categoría la sigue tomando siempre.
-- 5. repay_cover(...) y undo_repay_cover(...): atómicas. La app calcula el plan y los textos
--    (domain/coverRepay.ts) y las funciones vuelven a validar lo básico.
--
-- security invoker: RLS aplica, así que solo se ven y tocan las filas del usuario.
-- Se puede ejecutar varias veces sin romper nada.

-- ---------- 1 y 2. Columnas ----------
alter table public.debt_payments
  add column if not exists repays_payment_id uuid
    references public.debt_payments(id) on delete cascade;

alter table public.debt_payments drop constraint if exists debt_payments_repays_not_self;
alter table public.debt_payments
  add constraint debt_payments_repays_not_self check (repays_payment_id is distinct from id);

create unique index if not exists debt_payments_repays_payment_id_key
  on public.debt_payments (repays_payment_id)
  where repays_payment_id is not null;

alter table public.movements
  add column if not exists offsets_movement_id uuid
    references public.movements(id) on delete cascade;

alter table public.movements drop constraint if exists movements_offsets_not_self;
alter table public.movements
  add constraint movements_offsets_not_self check (offsets_movement_id is distinct from id);

create index if not exists movements_offsets_movement_id_idx
  on public.movements (offsets_movement_id)
  where offsets_movement_id is not null;

-- ---------- 3. Al borrar I, se borra R ----------
create or replace function public.movements_repay_delete_payment()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from public.debt_payments
   where id = old.debt_payment_id
     and repays_payment_id is not null;
  return null;
end;
$$;

drop trigger if exists movements_repay_delete_payment on public.movements;
create trigger movements_repay_delete_payment
  after delete on public.movements
  for each row
  when (old.debt_payment_id is not null)
  execute function public.movements_repay_delete_payment();

-- ---------- 4. K sigue a G (la fecha, solo mientras es interna) ----------
create or replace function public.movements_cover_follow()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.movements k
     set date        = case when k.status = 'interno' then new.date else k.date end,
         month_id    = new.month_id,
         category_id = new.category_id,
         sort        = case when k.category_id <> new.category_id then new.sort else k.sort end,
         pay_group   = case when k.category_id <> new.category_id then new.pay_group else k.pay_group end
   where k.covers_movement_id = new.id;
  return null;
end;
$$;

-- ---------- 5. Me lo ha pagado ----------
create or replace function public.repay_cover(
  p_payment        uuid,  -- el abono A (−X) de la compensación K
  p_date           date,  -- fecha del pago
  p_month          uuid,  -- null = mismo mes que el gasto; si no, el mes del pago
  p_category       uuid,  -- categoría de I y J (solo en un mes posterior)
  p_income_concept text,  -- concepto de I: "Carlos (devuelve su parte)"
  p_offset_concept text,  -- concepto de J: "Ya contado en diciembre 2026"
  p_group          text   -- grupo de I y J: "Cena · Carlos te lo pagó"
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  a          public.debt_payments%rowtype;
  k          public.movements%rowtype;
  v_k_month  public.months%rowtype;
  v_month    public.months%rowtype;
  v_date_ym  int;
  v_r        uuid;
  v_i        uuid;
  v_sort     int;
begin
  if auth.uid() is null then
    raise exception 'No hay sesión iniciada' using errcode = '42501';
  end if;

  select * into a from public.debt_payments where id = p_payment;
  if not found then
    raise exception 'No existe el abono %', p_payment using errcode = 'P0002';
  end if;
  select * into k from public.movements
   where debt_payment_id = a.id and covers_movement_id is not null
   limit 1;
  if not found then
    raise exception 'Este abono no es la parte de otra persona en un gasto.' using errcode = '22023';
  end if;
  if exists (select 1 from public.debt_payments where repays_payment_id = a.id) then
    raise exception 'Esa persona ya te pagó su parte.' using errcode = '22023';
  end if;
  if p_date is null then
    raise exception 'Escribe la fecha del pago.' using errcode = '22023';
  end if;

  select * into v_k_month from public.months where id = k.month_id;
  v_date_ym := extract(year from p_date)::int * 100 + extract(month from p_date)::int;

  if p_month is null then
    -- Mismo mes: K pasa a cobrado con la fecha del pago.
    if v_k_month.closed then
      raise exception 'El mes del gasto está cerrado.' using errcode = '22023';
    end if;
    if v_date_ym <> v_k_month.ym then
      raise exception 'La fecha tiene que caer en el mes del gasto.' using errcode = '22023';
    end if;
    insert into public.debt_payments (debt_id, ym, amount, status, concept, repays_payment_id)
    values (a.debt_id, v_k_month.ym, -k.amount, 'pagado', a.concept, a.id);
    update public.movements set status = 'cobrado', date = p_date where id = k.id;
    return;
  end if;

  -- Mes posterior: I (cobrado) y J (interno) que suman 0, y R.
  select * into v_month from public.months where id = p_month;
  if not found then
    raise exception 'No existe el mes %', p_month using errcode = 'P0002';
  end if;
  if v_month.closed then
    raise exception 'El mes del pago está cerrado.' using errcode = '22023';
  end if;
  if v_month.ym <= v_k_month.ym or v_date_ym <> v_month.ym then
    raise exception 'La fecha tiene que caer en un mes posterior al del gasto.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.categories c
     where c.id = p_category and (c.month_id is null or c.month_id = v_month.id)
  ) then
    raise exception 'Elige una categoría.' using errcode = '22023';
  end if;

  insert into public.debt_payments (debt_id, ym, amount, status, concept, repays_payment_id)
  values (a.debt_id, v_month.ym, -k.amount, 'pagado', a.concept, a.id)
  returning id into v_r;

  select coalesce(max(sort) + 1, 0) into v_sort
    from public.movements
   where month_id = v_month.id and category_id = p_category;

  insert into public.movements (
    month_id, category_id, date, amount, concept, status,
    recurring_id, debt_payment_id, sort, pay_group, created_at
  )
  values (
    v_month.id, p_category, p_date, k.amount, coalesce(p_income_concept, ''), 'cobrado',
    null, v_r, v_sort, nullif(btrim(p_group), ''), clock_timestamp()
  )
  returning id into v_i;

  insert into public.movements (
    month_id, category_id, date, amount, concept, status,
    recurring_id, offsets_movement_id, sort, pay_group, created_at
  )
  values (
    v_month.id, p_category, p_date, -k.amount, coalesce(p_offset_concept, ''), 'interno',
    null, v_i, v_sort + 1, nullif(btrim(p_group), ''), clock_timestamp()
  );
end;
$$;

revoke all on function public.repay_cover(uuid, date, uuid, uuid, text, text, text)
  from public, anon;
grant execute on function public.repay_cover(uuid, date, uuid, uuid, text, text, text)
  to authenticated;

-- ---------- Deshacer ----------
create or replace function public.undo_repay_cover(
  p_payment uuid  -- el abono A o su devolución R
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r       public.debt_payments%rowtype;
  i       public.movements%rowtype;
  k       public.movements%rowtype;
  v_date  date;
begin
  if auth.uid() is null then
    raise exception 'No hay sesión iniciada' using errcode = '42501';
  end if;

  select * into r from public.debt_payments
   where (id = p_payment and repays_payment_id is not null) or repays_payment_id = p_payment
   limit 1;
  if not found then
    raise exception 'Esa parte no está pagada.' using errcode = '22023';
  end if;

  select * into i from public.movements where debt_payment_id = r.id limit 1;
  if found then
    -- Mes posterior: se borran I (J va en cascada y el trigger borra R).
    if exists (select 1 from public.months where id = i.month_id and closed) then
      raise exception 'El mes del pago está cerrado.' using errcode = '22023';
    end if;
    delete from public.movements where id = i.id;
    delete from public.debt_payments where id = r.id;
    return;
  end if;

  -- Mismo mes: K vuelve a interno con la fecha de G.
  select * into k from public.movements
   where debt_payment_id = r.repays_payment_id and covers_movement_id is not null
   limit 1;
  if found then
    if exists (select 1 from public.months where id = k.month_id and closed) then
      raise exception 'El mes del gasto está cerrado.' using errcode = '22023';
    end if;
    select date into v_date from public.movements where id = k.covers_movement_id;
    update public.movements
       set status = 'interno', date = coalesce(v_date, k.date)
     where id = k.id;
  end if;
  delete from public.debt_payments where id = r.id;
end;
$$;

revoke all on function public.undo_repay_cover(uuid) from public, anon;
grant execute on function public.undo_repay_cover(uuid) to authenticated;
