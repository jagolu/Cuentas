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

## Cloudflare Workers (hosting)
La app se sirve como **Worker con assets estáticos** (sin código de servidor). La configuración está en `wrangler.jsonc`: publica `dist/` y, con `not_found_handling: "single-page-application"`, cualquier ruta de la SPA (`/mes/202612` al recargar) devuelve `index.html`.

1. Sube el repo a GitHub (puede ser privado).
2. https://dash.cloudflare.com → **Workers & Pages → Create → Import a repository** → conecta GitHub y elige el repo.
3. Configuración del build:
   - **Build command:** `npm run build`
   - **Deploy command:** `npx wrangler deploy` (el valor por defecto)
   - **Build variables** (Settings → Build → Variables and secrets): `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`. Tienen que ser variables **de build**, porque Vite las incrusta al compilar; no basta con ponerlas como variables del Worker en tiempo de ejecución.
4. **Deploy.** La URL será `https://cuentas.<tu-subdominio>.workers.dev`. Cada `git push` a `main` vuelve a desplegar.
5. En Supabase (Authentication → URL Configuration), pon esa URL como **Site URL**.

> El plan gratuito de Workers incluye 100.000 peticiones al día, y servir assets estáticos no cuenta contra ese límite.

## Instalar en el móvil
Abre la URL en el navegador del móvil → "Añadir a pantalla de inicio".

## Copias de seguridad
El plan gratuito de Supabase no incluye copias descargables. Usa **Ajustes → Descargar copia** de vez en cuando; hay una tarea opcional para automatizarlo.
