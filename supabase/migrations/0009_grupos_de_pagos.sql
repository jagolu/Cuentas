-- 0009 · Grupos de pagos dentro de su categoría en la pantalla Mes.
--
-- movements.pay_group: nombre del grupo al que se ha juntado el pago. En el Mes, los pagos de
-- una misma categoría con el mismo nombre (sin distinguir mayúsculas) salen en una sola línea
-- azul con la suma, que se despliega para ver cada pago. Solo es visual: los importes, el estado
-- y la pantalla Banco no cambian. null = pago suelto (todos los que ya existen y los que crea
-- open_month).
--
-- Se agrupa y se desagrupa con un update normal de la columna (RLS ya protege la tabla).
-- Se puede ejecutar varias veces sin romper nada.

alter table public.movements
  add column if not exists pay_group text;

alter table public.movements
  drop constraint if exists movements_pay_group_not_blank;

alter table public.movements
  add constraint movements_pay_group_not_blank
  check (pay_group is null or btrim(pay_group) <> '');
