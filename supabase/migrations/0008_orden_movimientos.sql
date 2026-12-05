-- 0008 · Orden de los pagos dentro de su categoría en la pantalla Mes.
--
-- movements.sort: posición del movimiento dentro de su categoría en ese mes. El Mes ordena por
-- sort, después por fecha y después por created_at. Las filas que ya existen (y las que crea
-- open_month) quedan con 0, así que conservan el orden de siempre (fecha y plantilla). La app da a
-- cada movimiento nuevo el siguiente número de su categoría, para que salga al final.
--
-- reorder_movements(p_ids): guarda el orden que se elige con las flechas ↑ ↓. Cada id toma su
-- posición en la lista (0, 1, 2…) en una sola sentencia.
--
-- security invoker: RLS aplica, así que solo se tocan las filas del usuario.
-- Se puede ejecutar varias veces sin romper nada.

alter table public.movements
  add column if not exists sort integer not null default 0;

create or replace function public.reorder_movements(p_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'No hay sesión iniciada' using errcode = '42501';
  end if;

  update public.movements m
     set sort = (t.n - 1)::int
    from unnest(coalesce(p_ids, '{}'::uuid[])) with ordinality as t(id, n)
   where m.id = t.id;
end;
$$;

revoke all on function public.reorder_movements(uuid[]) from public, anon;
grant execute on function public.reorder_movements(uuid[]) to authenticated;
