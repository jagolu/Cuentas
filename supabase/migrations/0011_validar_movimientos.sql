-- 0011 · Validar los movimientos del mes contra el extracto del banco.
--
-- movements.validated: el pago ya se ha comprobado en el banco desde «Validar» en la pantalla
-- Mes, y deja de salir en esa lista. Es solo una marca de revisión: los importes, el estado y la
-- pantalla Banco no cambian. false = sin validar (todos los que ya existen, los nuevos y los que
-- crean open_month y set_movement_cover, que no la indican).
--
-- Se valida con un update normal de la columna (RLS ya protege la tabla).
-- Se puede ejecutar varias veces sin romper nada.

alter table public.movements
  add column if not exists validated boolean not null default false;
