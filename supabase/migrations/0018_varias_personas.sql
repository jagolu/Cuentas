-- 0018 · Pago por varias personas (spec 07 §8.6).
--
-- Un gasto G puede ser de varias personas a la vez (p. ej. una cena de 90 € en la que Carlos me
-- debe 30 € y Ana 20 €): una compensación K y un abono A por persona. El esquema no cambia
-- (covers_movement_id ya admitía varias K por gasto) y los triggers de la 0010 ya trabajan K a K.
--
-- set_movement_covers(...) sustituye a set_movement_cover de la 0010 (que se queda, sin usar):
-- deja G enlazado a exactamente las personas de p_covers, en una sola transacción.
--   · Las K que ya había se emparejan por la deuda de su abono: si la persona sigue, K y A toman la
--     parte nueva; si no, K se borra (y su trigger borra A).
--   · Las personas nuevas reciben una K y un A nuevos, en el grupo p_group, y G entra en él.
--   · Con p_covers vacío se quitan todas y G se queda con el grupo p_group (o sin grupo).
--   · Las deudas saldadas se reabren.
-- La app valida y calcula los textos y el grupo (domain/cover.ts); la función vuelve a validar lo
-- básico.
--
-- security invoker: RLS aplica, así que solo se ven y tocan las filas del usuario.
-- Se puede ejecutar varias veces sin romper nada.

create or replace function public.set_movement_covers(
  p_movement uuid,   -- el gasto G
  p_covers   jsonb,  -- [{ "debt": uuid, "amount": X > 0, "concept": "Carlos (su parte)", "payment_concept": "Cena" }]
  p_group    text    -- grupo de las K nuevas y de G; con p_covers vacío, el que le queda a G (o null)
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  g          public.movements%rowtype;
  c          jsonb;
  v_debt     uuid;
  v_amount   numeric;
  v_dir      text;
  v_debts    uuid[] := '{}';
  v_total    numeric := 0;
  v_ym       int;
  v_k        uuid;
  v_a        uuid;
  v_created  boolean := false;
begin
  if auth.uid() is null then
    raise exception 'No hay sesión iniciada' using errcode = '42501';
  end if;

  select * into g from public.movements where id = p_movement;
  if not found then
    raise exception 'No existe el movimiento %', p_movement using errcode = 'P0002';
  end if;
  if p_covers is null or jsonb_typeof(p_covers) <> 'array' then
    raise exception 'p_covers tiene que ser una lista.' using errcode = '22023';
  end if;

  -- Quitar el enlace: borrar todas las K (su trigger borra cada A).
  if jsonb_array_length(p_covers) = 0 then
    if exists (select 1 from public.movements where covers_movement_id = g.id) then
      delete from public.movements where covers_movement_id = g.id;
      update public.movements set pay_group = nullif(btrim(p_group), '') where id = g.id;
    end if;
    return;
  end if;

  if g.covers_movement_id is not null or g.debt_payment_id is not null or g.amount <= 0 then
    raise exception 'Solo un gasto se puede pagar por otra persona.' using errcode = '22023';
  end if;

  for c in select value from jsonb_array_elements(p_covers) loop
    v_debt := (c ->> 'debt')::uuid;
    v_amount := (c ->> 'amount')::numeric;
    select direction into v_dir from public.debts where id = v_debt;
    if not found or v_dir <> 'me_deben' then
      raise exception 'Solo se puede enlazar a alguien que te debe.' using errcode = '22023';
    end if;
    if v_amount is null or v_amount <= 0 then
      raise exception 'La parte tiene que ser mayor que 0.' using errcode = '22023';
    end if;
    if v_debt = any (v_debts) then
      raise exception 'Esa persona ya está en la lista.' using errcode = '22023';
    end if;
    v_debts := v_debts || v_debt;
    v_total := v_total + v_amount;
  end loop;
  if v_total > g.amount then
    raise exception 'Entre todos no puede pasar del gasto.' using errcode = '22023';
  end if;

  select ym into v_ym from public.months where id = g.month_id;

  -- Fuera las K de personas que ya no están (o sin abono), y las repetidas de una misma deuda.
  delete from public.movements k
   where k.covers_movement_id = g.id
     and not exists (
       select 1 from public.debt_payments a
        where a.id = k.debt_payment_id and a.debt_id = any (v_debts)
     );
  delete from public.movements k
   using public.debt_payments a, public.movements k2, public.debt_payments a2
   where k.covers_movement_id = g.id
     and a.id = k.debt_payment_id
     and k2.covers_movement_id = g.id
     and a2.id = k2.debt_payment_id
     and a2.debt_id = a.debt_id
     and k2.id < k.id;

  for c in select value from jsonb_array_elements(p_covers) loop
    v_debt := (c ->> 'debt')::uuid;
    v_amount := (c ->> 'amount')::numeric;

    select k.id, k.debt_payment_id into v_k, v_a
      from public.movements k
      join public.debt_payments a on a.id = k.debt_payment_id
     where k.covers_movement_id = g.id and a.debt_id = v_debt
     limit 1;

    if found then
      -- La persona sigue: cambia su parte. El grupo se queda como esté.
      update public.debt_payments
         set ym = v_ym, amount = -v_amount, concept = coalesce(c ->> 'payment_concept', '')
       where id = v_a;
      update public.movements
         set amount = -v_amount, concept = coalesce(c ->> 'concept', '')
       where id = v_k;
    else
      insert into public.debt_payments (debt_id, ym, amount, status, concept)
      values (v_debt, v_ym, -v_amount, 'pagado', coalesce(c ->> 'payment_concept', ''))
      returning id into v_a;

      -- clock_timestamp(): cada K con un created_at creciente, en el orden de p_covers.
      insert into public.movements (
        month_id, category_id, date, amount, concept, status,
        recurring_id, debt_payment_id, covers_movement_id, sort, pay_group, created_at
      )
      values (
        g.month_id, g.category_id, g.date, -v_amount, coalesce(c ->> 'concept', ''), 'interno',
        null, v_a, g.id, g.sort, nullif(btrim(p_group), ''), clock_timestamp()
      );
      v_created := true;
    end if;

    update public.debts set closed = false where id = v_debt and closed;
  end loop;

  if v_created then
    update public.movements set pay_group = nullif(btrim(p_group), '') where id = g.id;
  end if;
end;
$$;

revoke all on function public.set_movement_covers(uuid, jsonb, text) from public, anon;
grant execute on function public.set_movement_covers(uuid, jsonb, text) to authenticated;
