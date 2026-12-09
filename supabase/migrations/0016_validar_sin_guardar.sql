-- 0016 · «Validar» del Mes ya no se guarda (spec 03).
--
-- Las validaciones no son persistentes: cada vez que se abre «Validar» se empieza de cero, con
-- todos los pagos del mes, y lo validado solo sale de la lista de esa ronda. La app ya no lee ni
-- escribe movements.validated (migración 0011), así que se quita la columna.
--
-- No toca ningún importe, estado ni cálculo.
-- Se puede ejecutar varias veces sin romper nada.

alter table public.movements drop column if exists validated;
