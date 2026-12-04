-- 0007 · Replanificar un abono de forma atómica (spec 07 §3 y §5).
--
-- La app calcula los cambios con domain/replan (como open_month con planNewMonth) y esta función
-- solo los aplica en una única transacción: o se aplica todo o nada.
--
-- Además, los movimientos `previsto` enlazados a esos abonos (movements.debt_payment_id, 0006)
-- se mantienen al día:
--   - abono pendiente con importe nuevo → el previsto toma ese importe, con signo según la deuda
--     (negativo = ingreso si 'me_deben', positivo = gasto si 'debo');
--   - abono borrado → se borra su previsto.
-- Los cobrados e internos no se tocan nunca.
--
-- security invoker: RLS aplica, así que solo se ven y tocan las filas del usuario.
-- Se puede ejecutar varias veces sin romper nada.

create or replace function public.apply_debt_replan(
  p_updated jsonb,  -- [{ id, ym, amount, status, concept }]
  p_created jsonb,  -- [{ debt_id, ym, amount, status, concept }]
  p_deleted jsonb   -- [id, ...]
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'No hay sesión iniciada' using errcode = '42501';
  end if;

  -- 1. Abonos que cambian.
  update public.debt_payments p
     set ym      = (u->>'ym')::int,
         amount  = (u->>'amount')::numeric,
         status  = u->>'status',
         concept = coalesce(u->>'concept', '')
    from jsonb_array_elements(coalesce(p_updated, '[]'::jsonb)) as u
   where p.id = (u->>'id')::uuid;

  -- 2. Sus previstos enlazados siguen al abono mientras esté pendiente.
  update public.movements m
     set amount = case d.direction when 'me_deben' then -p.amount else p.amount end
    from public.debt_payments p
    join public.debts d on d.id = p.debt_id
   where m.debt_payment_id = p.id
     and m.status = 'previsto'
     and p.status = 'pendiente'
     and p.id in (
       select (u->>'id')::uuid from jsonb_array_elements(coalesce(p_updated, '[]'::jsonb)) as u
     );

  -- 3. Abonos que desaparecen, con sus previstos.
  delete from public.movements
   where status = 'previsto'
     and debt_payment_id in (
       select x::uuid from jsonb_array_elements_text(coalesce(p_deleted, '[]'::jsonb)) as x
     );
  delete from public.debt_payments
   where id in (
     select x::uuid from jsonb_array_elements_text(coalesce(p_deleted, '[]'::jsonb)) as x
   );

  -- 4. Abonos nuevos (mes extra o perdonado).
  insert into public.debt_payments (debt_id, ym, amount, status, concept)
  select (c->>'debt_id')::uuid,
         (c->>'ym')::int,
         (c->>'amount')::numeric,
         coalesce(c->>'status', 'pendiente'),
         coalesce(c->>'concept', '')
    from jsonb_array_elements(coalesce(p_created, '[]'::jsonb)) as c;
end;
$$;

revoke all on function public.apply_debt_replan(jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.apply_debt_replan(jsonb, jsonb, jsonb) to authenticated;
