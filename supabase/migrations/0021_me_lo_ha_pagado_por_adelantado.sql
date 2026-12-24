-- «Me lo ha pagado» en un mes abierto por adelantado (spec 07 §8.8).
-- Un gasto de enero apuntado el 24 de diciembre se puede dar por pagado con fecha de diciembre:
-- la compensación sigue en enero. Es la función `repay_cover` de la 0019; solo cambia la
-- comprobación de la fecha cuando el pago se apunta en el mes del gasto.
-- Se puede ejecutar dos veces sin error. Necesita la 0019.

create or replace function public.repay_cover(
  p_payment        uuid,  -- el abono A (−X) de la compensación K
  p_date           date,  -- fecha del pago
  p_month          uuid,  -- null = se apunta en el mes del gasto; si no, el mes del pago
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
    -- En el mes del gasto: K pasa a cobrado con la fecha del pago.
    if v_k_month.closed then
      raise exception 'El mes del gasto está cerrado.' using errcode = '22023';
    end if;
    -- Un mes abierto por adelantado admite fechas anteriores: desde el mes actual o el de K.
    if v_date_ym > v_k_month.ym then
      raise exception 'La fecha no puede ser posterior al mes del gasto.' using errcode = '22023';
    end if;
    if p_date < date_trunc('month', least(
         make_date(v_k_month.ym / 100, v_k_month.ym % 100, 1), k.date, current_date
       )::timestamp)::date then
      raise exception 'La fecha es demasiado anterior al mes del gasto.' using errcode = '22023';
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
