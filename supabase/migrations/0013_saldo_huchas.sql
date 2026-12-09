-- 0013 · Saldo de las huchas (spec 01 §7).
--
-- recurring.initial_balance: lo que ya llevaba ahorrado en la hucha antes de apuntar sus cuotas en
-- la app (los meses del Excel). El saldo no se guarda: la app lo calcula como saldo inicial + cuotas
-- `cobrado` o `interno` sin abono enlazado (domain/jarBalance). Nunca negativo; 0 por defecto
-- (también en los recurrentes que no son huchas y en los pagos aplazados).
--
-- La tabla ya tiene sus permisos (0003), así que no hace falta ningún grant nuevo.
-- Se puede ejecutar varias veces sin romper nada.

alter table public.recurring
  add column if not exists initial_balance numeric(12,2) not null default 0;
alter table public.recurring drop constraint if exists recurring_initial_balance_check;
alter table public.recurring
  add constraint recurring_initial_balance_check check (initial_balance >= 0);
