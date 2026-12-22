-- 0020 · Borrar los datos de un mes cerrado (spec 08).
--
-- Se borran los movimientos, presupuestos y categorías «solo este mes» de un mes cerrado y ya
-- terminado, y queda su resumen. El mes no se borra: sigue saliendo en Histórico.
--
-- 1. months.snapshot: el resumen guardado (importes, porcentajes y colores del Histórico, total
--    gastado por categoría y aportaciones a cada hucha). null = el mes conserva sus datos.
--    Un mes con snapshot no se puede reabrir (check).
-- 2. purge_month(...): guarda el resumen y borra, en una sola transacción. La app calcula el
--    resumen y qué movimientos se borran (domain/monthPurge.ts). La función vuelve a comprobar lo
--    importante: nada enlazado a Atrasos ni el marcador del banco se puede borrar por aquí. Así no
--    saltan los triggers de la 0010 y la 0019, que borrarían abonos y cambiarían las deudas.
--
-- security invoker: RLS aplica, así que solo se ven y tocan las filas del usuario.
-- La tabla months ya tiene sus permisos (0003), así que no hace falta ningún grant de tabla.
-- Se puede ejecutar varias veces sin romper nada.

-- ---------- 1. Resumen guardado ----------
alter table public.months add column if not exists snapshot jsonb;
alter table public.months drop constraint if exists months_snapshot_closed;
alter table public.months
  add constraint months_snapshot_closed check (snapshot is null or closed);

-- ---------- 2. Guardar el resumen y borrar ----------
create or replace function public.purge_month(
  p_month     uuid,
  p_snapshot  jsonb,   -- MonthSnapshot (domain/types.ts)
  p_movements uuid[]   -- movimientos que se borran; el resto del mes se conserva
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  m     public.months%rowtype;
  v_ids uuid[] := coalesce(p_movements, '{}');
begin
  if auth.uid() is null then
    raise exception 'No hay sesión iniciada' using errcode = '42501';
  end if;

  select * into m from public.months where id = p_month for update;
  if not found then
    raise exception 'No existe el mes %', p_month using errcode = 'P0002';
  end if;
  if m.snapshot is not null then
    raise exception 'Los datos de este mes ya están borrados.' using errcode = '22023';
  end if;
  if not m.closed then
    raise exception 'Cierra el mes antes de borrar sus datos.' using errcode = '22023';
  end if;
  -- El mes tiene que haber terminado en España (el servidor va en UTC).
  if m.ym >= to_char(now() at time zone 'Europe/Madrid', 'YYYYMM')::int then
    raise exception 'El mes todavía no ha terminado.' using errcode = '22023';
  end if;
  if p_snapshot is null or jsonb_typeof(p_snapshot) <> 'object' then
    raise exception 'Falta el resumen del mes.' using errcode = '22023';
  end if;
  if exists (select 1 from public.movements where month_id = m.id and status = 'previsto') then
    raise exception 'El mes tiene previstos sin cobrar.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.movements x
     where x.id = any(v_ids)
       and (x.month_id <> m.id
            or x.debt_payment_id is not null
            or x.covers_movement_id is not null
            or exists (select 1 from public.movements y
                        where (y.covers_movement_id = x.id or y.offsets_movement_id = x.id)
                          and y.id <> all(v_ids))
            or exists (select 1 from public.settings s where s.bank_checkpoint_id = x.id))
  ) then
    raise exception 'Hay movimientos de Atrasos o del banco que no se pueden borrar.'
      using errcode = '22023';
  end if;

  delete from public.movements where month_id = m.id and id = any(v_ids);
  delete from public.month_budgets where month_id = m.id;
  -- Las categorías «solo este mes» se van, salvo las que usa un movimiento conservado.
  delete from public.categories c
   where c.month_id = m.id
     and not exists (select 1 from public.movements x where x.category_id = c.id);
  update public.months set snapshot = p_snapshot where id = m.id;
end;
$$;

revoke all on function public.purge_month(uuid, jsonb, uuid[]) from public, anon;
grant execute on function public.purge_month(uuid, jsonb, uuid[]) to authenticated;
