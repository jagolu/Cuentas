-- 0005 · Categorías solo para un mes (p. ej. «Viaje», 150 €).
--
-- 1. categories.month_id: si tiene valor, la categoría existe solo en ese mes. No se copia al
--    abrir meses nuevos ni sale en Ajustes. Al borrar el mes se borra con él.
-- 2. La FK movements.category_id pasa de `restrict` a `no action`. Se sigue sin poder borrar una
--    categoría con movimientos, pero la comprobación se hace al final de la sentencia, así que al
--    borrar un mes caen a la vez sus movimientos y sus categorías del mes sin chocar.
--
-- Se puede ejecutar varias veces sin romper nada.

alter table public.categories
  add column if not exists month_id uuid references public.months(id) on delete cascade;

create index if not exists categories_month_idx on public.categories(month_id);

alter table public.movements drop constraint if exists movements_category_id_fkey;
alter table public.movements
  add constraint movements_category_id_fkey foreign key (category_id)
  references public.categories(id) on delete no action;
