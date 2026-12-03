-- =====================================================================
-- Cuentas · 0002: abrir un mes de forma atómica
-- Pega este fichero en Supabase → SQL Editor → New query → Run (después de 0001).
-- Se puede ejecutar más de una vez sin romper nada.
-- =====================================================================
--
-- La app calcula el plan del mes (domain/planNewMonth, validado contra el Excel) y esta función
-- solo lo inserta en una única transacción: o se crea todo (mes + presupuestos + movimientos)
-- o no se crea nada.
--
-- security invoker: se ejecuta con los permisos del usuario, así que RLS aplica y
-- user_id se rellena con default auth.uid().
--
-- Si el mes ya existe, falla con unique_violation (23505) por la restricción unique (user_id, ym).

create or replace function public.open_month(
  p_month     jsonb,   -- { ym, base_income, savings, carry_over }
  p_budgets   jsonb,   -- [{ category_id, original, prevision }]
  p_movements jsonb    -- [{ category_id, date, amount, concept, status, recurring_id }]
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
    (month_id, category_id, date, amount, concept, status, recurring_id, created_at)
  select m.id,
         (x->>'category_id')::uuid,
         (x->>'date')::date,
         (x->>'amount')::numeric,
         coalesce(x->>'concept', ''),
         coalesce(x->>'status', 'previsto'),
         nullif(x->>'recurring_id', '')::uuid,
         now() + (n * interval '1 microsecond')
  from jsonb_array_elements(coalesce(p_movements, '[]'::jsonb)) with ordinality as t(x, n);

  return m;
end;
$$;

-- Solo los usuarios con sesión pueden llamarla.
revoke all on function public.open_month(jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.open_month(jsonb, jsonb, jsonb) to authenticated;
