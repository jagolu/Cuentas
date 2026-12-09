-- 0015 · Borrar una deuda no toca los meses (spec 07 §6 y §8.3).
--
-- Hasta ahora, al borrar una deuda sus abonos caían en cascada y el trigger
-- debt_payments_delete_cover (0010) borraba también sus compensaciones K del Mes. Ahora borrar la
-- deuda solo la quita de Atrasos: ningún movimiento de ningún mes se borra ni cambia de importe.
--
-- Antes de borrar la deuda, sus compensaciones pierden covers_movement_id y se quedan como
-- movimientos normales (el abono que tenían desaparece y la FK deja debt_payment_id a null, como
-- en el resto de movimientos enlazados). Sin covers_movement_id, el trigger de la 0010 ya no las
-- borra, ni ahora ni al borrar más adelante otro abono.
--
-- Borrar un abono suelto (o quitar el enlace de un gasto) sigue igual: su compensación se borra.
-- La app solo deja borrar una deuda con resto 0 y sin abonos pendientes (canDeleteDebt).
--
-- security invoker: RLS aplica, así que solo se ven y tocan las filas del usuario.
-- Se puede ejecutar varias veces sin romper nada.

create or replace function public.debts_keep_covers()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.movements
     set covers_movement_id = null
   where covers_movement_id is not null
     and debt_payment_id in (select id from public.debt_payments where debt_id = old.id);
  return old;
end;
$$;

drop trigger if exists debts_keep_covers on public.debts;
create trigger debts_keep_covers
  before delete on public.debts
  for each row
  execute function public.debts_keep_covers();
