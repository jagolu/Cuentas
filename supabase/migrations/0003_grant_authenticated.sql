-- 0003 · Permisos de tabla para el rol `authenticated`.
--
-- Los proyectos nuevos de Supabase ya no conceden privilegios por defecto a `anon` ni a
-- `authenticated` sobre las tablas de `public`. Sin estos GRANT, Postgres rechaza las consultas
-- ("permission denied", 42501) antes de llegar a evaluar RLS.
-- La seguridad la sigue poniendo la política `own_rows` (user_id = auth.uid()) de 0001.
-- `anon` no recibe nada: sin sesión no se puede leer ni escribir.
-- Se puede ejecutar varias veces: GRANT es idempotente.

grant usage on schema public to authenticated;

grant select, insert, update, delete
  on public.settings,
     public.categories,
     public.recurring,
     public.months,
     public.month_budgets,
     public.movements
  to authenticated;
