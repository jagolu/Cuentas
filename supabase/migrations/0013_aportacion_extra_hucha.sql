-- 0013 · Aportación extra a una hucha (spec 07 §11).
--
-- movements.extra_jar_id: el movimiento (un gasto cobrado o interno) es una aportación extra a esa
-- hucha, fuera de su cuota. Es solo un enlace: la cuota del mes no cambia ni cambian los cálculos.
-- La fase 14 (saldo de las huchas) la sumará. null en el resto de movimientos, también en los que
-- crean open_month y set_movement_cover, que no la indican.
--
-- Borrar la hucha deja el gasto sin enlace (on delete set null).
-- Se puede ejecutar varias veces sin romper nada.

alter table public.movements
  add column if not exists extra_jar_id uuid references public.recurring(id) on delete set null;

create index if not exists movements_extra_jar_id_idx
  on public.movements (extra_jar_id)
  where extra_jar_id is not null;
