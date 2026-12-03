# Cuentas

App personal de finanzas que sustituye la hoja mensual de Google Sheets.

## Empezar con Claude Code
1. Descomprime esta carpeta, entra en ella y ejecuta `git init`.
2. Ejecuta `claude`.
3. Escribe `/siguiente-tarea` y repítelo tarea a tarea (fase 0 → 6). Revisa lo que hace y haz commit en cada paso.
4. Cuando quieras comprobar el estado: `/verificar`.
5. Antes de la fase 2, crea el proyecto de Supabase siguiendo `docs/specs/05-despliegue.md`.

## Mapa
- `CLAUDE.md`: instrucciones permanentes para Claude Code.
- `docs/ROADMAP.md`: fases y tareas con casillas.
- `docs/specs/`: qué tiene que hacer la app (dominio, datos, pantallas, banco, despliegue, casos de prueba).
- `docs/reference/`: lógica ya probada contra el Excel, para portarla.
- `supabase/migrations/`: SQL de la base de datos.
- `.claude/`: permisos y comandos (`/siguiente-tarea`, `/verificar`, `/nueva-migracion`).
