-- 0004 · Marcas de movimientos y superhuchas.
--
-- 1. Estado 'interno' (punto azul): movimientos que no pasan por el banco (ajustes, huchas
--    internas). Cuentan como gastados igual que los cobrados, pero no salen en la pantalla Banco.
-- 2. recurring.initial_status: con qué estado nace el movimiento al abrir un mes.
-- 3. recurring.jar_group: alias de la "superhucha" que agrupa varias huchas en la pantalla Mes.
-- 4. months.first_movement_id: primer gasto imputado del mes (el amarillo del Excel).
--
-- Se puede ejecutar varias veces sin romper nada. open_month (0002) ya copia el `status` de
-- cada movimiento del plan, así que no hay que tocarla.

alter table public.movements drop constraint if exists movements_status_check;
alter table public.movements
  add constraint movements_status_check check (status in ('previsto','cobrado','interno'));

alter table public.recurring
  add column if not exists initial_status text not null default 'previsto';
alter table public.recurring drop constraint if exists recurring_initial_status_check;
alter table public.recurring
  add constraint recurring_initial_status_check
  check (initial_status in ('previsto','cobrado','interno'));

alter table public.recurring add column if not exists jar_group text;

alter table public.months add column if not exists first_movement_id uuid;
do $$ begin
  alter table public.months
    add constraint months_first_movement_fk foreign key (first_movement_id)
    references public.movements(id) on delete set null;
exception when duplicate_object then null; end $$;
