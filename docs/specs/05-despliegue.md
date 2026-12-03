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

## Vercel (hosting)
1. Sube el repo a GitHub (puede ser privado).
2. https://vercel.com → **Add New → Project** → importa el repo. Framework: Vite (lo detecta solo).
3. **Environment Variables:** `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
4. **Deploy.** Cada `git push` a `main` vuelve a desplegar.
5. Para que funcionen las rutas de la SPA (`/mes/202612` al recargar), añade `vercel.json` con un rewrite de todo a `/index.html`.
6. Si en Supabase Auth hay que configurar URLs (Authentication → URL Configuration), pon como Site URL tu dominio de Vercel.

## Instalar en el móvil
Abre la URL en el navegador del móvil → "Añadir a pantalla de inicio".

## Copias de seguridad
El plan gratuito de Supabase no incluye copias descargables. Usa **Ajustes → Descargar copia** de vez en cuando; hay una tarea opcional para automatizarlo.
