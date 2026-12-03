---
description: Crea una migración SQL nueva para Supabase
---
Necesito un cambio en la base de datos: $ARGUMENTS

1. Lee `docs/specs/02-modelo-datos.md` y las migraciones de `supabase/migrations/`.
2. Crea `supabase/migrations/000N_descripcion.sql` con el siguiente número libre. **Nunca** edites una migración existente.
3. Toda tabla nueva lleva `user_id uuid not null default auth.uid()`, RLS activado y la política `own_rows`.
4. Que se pueda ejecutar dos veces sin error (`if not exists`, `drop policy if exists`…).
5. Actualiza `docs/specs/02-modelo-datos.md`, los tipos de TypeScript, `MemoryRepo` y `SupabaseRepo`.
6. Recuérdame al final que tengo que pegar el SQL en Supabase → SQL Editor → Run.
