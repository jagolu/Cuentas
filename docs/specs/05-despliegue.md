# 05 · Despliegue (gratis)

## Supabase (base de datos + login)
1. Crea una cuenta en https://supabase.com → **New project** (región: West EU / Frankfurt o Irlanda). Guarda bien la contraseña de la base de datos.
2. **SQL Editor → New query**: pega `supabase/migrations/0001_init.sql` y pulsa **Run**. Haz lo mismo con cada migración nueva, en orden.
3. **Authentication → Sign In / Providers → Email**: déjalo activado. En **Authentication → Settings** desactiva **"Allow new users to sign up"**, para que nadie más pueda registrarse.
4. **Authentication → Users → Add user → Create new user**: tu email + contraseña, marcando "Auto confirm user".
5. **Project Settings → API**: copia la **Project URL** y la **anon public key**.

> El plan gratuito pausa el proyecto si pasa ~1 semana sin actividad. Se reactiva desde el panel con un clic y los datos no se pierden. Más adelante se puede añadir un "ping" semanal, por ejemplo con un cron de GitHub Actions (fase opcional).

## Local
```bash
cp .env.example .env.local   # pega URL y anon key
npm install
npm run dev
```

## Cloudflare Pages (hosting)
Desplegada en **https://cuentas-4j9.pages.dev**. No hace falta ningún fichero de configuración: si `dist/` no tiene `404.html`, Pages sirve `index.html` en cualquier ruta, así que las rutas de la SPA (`/mes/202612` al recargar) funcionan solas.

1. Sube el repo a GitHub (puede ser privado).
2. https://dash.cloudflare.com → **Workers & Pages → Create → Pages → Connect to Git** → elige el repo.
3. Build settings:
   - **Framework preset:** None (o React (Vite)).
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Environment variables:** `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`. Vite las incrusta al compilar; si faltan, la app arranca en modo demo.
4. **Save and Deploy.** Cada `git push` a `main` vuelve a desplegar.
5. En Supabase (Authentication → URL Configuration), pon la URL de Pages como **Site URL**.

> Si al entrar sale "No se pudieron cargar tus datos" y la consola muestra `42501 permission denied`, falta la migración `0003_grant_authenticated.sql` (los proyectos nuevos de Supabase no dan permisos de tabla por defecto).

## Instalar en el móvil
Abre la URL en el navegador del móvil → "Añadir a pantalla de inicio".

## Copias de seguridad
El plan gratuito de Supabase no incluye copias descargables. Usa **Ajustes → Descargar copia** de vez en cuando; hay una tarea opcional para automatizarlo.
