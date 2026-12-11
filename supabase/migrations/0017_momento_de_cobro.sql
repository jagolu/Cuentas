-- 0017 · Momento de cobro de los movimientos (spec 04).
--
-- movements.cleared_at: el instante en que el movimiento pasó a `cobrado`. «Apuntados después del
-- marcador» compara con el del marcador en vez de con created_at: un previsto que se creó al abrir
-- el mes (día 1) y se cobró el día 10 marca el día 10, no el día 1.
--
-- Lo pone un trigger y la app no lo envía nunca:
--   · al crear un movimiento ya cobrado, su created_at;
--   · al pasar a cobrado (desde previsto o interno), now();
--   · si sigue cobrado, conserva el que tenía (editar el importe o la fecha no lo mueve);
--   · si deja de estar cobrado, null.
--
-- Relleno de los cobrados que ya existían, cuyo momento de cobro no se guardó: el más tardío entre
-- created_at y el inicio del día de su fecha (UTC). Un previsto creado el día 1 y cobrado el 10 queda
-- el día 10; uno apuntado ya cobrado se queda con su created_at.
--
-- No toca ningún importe, estado ni cálculo.
-- Se puede ejecutar varias veces sin romper nada.

alter table public.movements
  add column if not exists cleared_at timestamptz;

-- ---------- 1. Relleno (sin el trigger, para que no lo pise) ----------

drop trigger if exists movements_cleared_at on public.movements;

update public.movements
   set cleared_at = greatest(created_at, date::timestamp at time zone 'UTC')
 where status = 'cobrado'
   and cleared_at is null;

-- ---------- 2. Trigger ----------

create or replace function public.movements_cleared_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.status <> 'cobrado' then
    new.cleared_at := null;
  elsif tg_op = 'INSERT' then
    new.cleared_at := coalesce(new.created_at, now());
  elsif old.status = 'cobrado' then
    new.cleared_at := coalesce(old.cleared_at, now());
  else
    new.cleared_at := now();
  end if;
  return new;
end;
$$;

create trigger movements_cleared_at
  before insert or update on public.movements
  for each row
  execute function public.movements_cleared_at();

-- ---------- 3. Índice (lista del banco: cobrados por momento de cobro) ----------

create index if not exists movements_cleared_at_idx
  on public.movements (user_id, cleared_at)
  where status = 'cobrado';
