# Cuentas: app de finanzas personales

App web personal (un solo usuario: Javi) que sustituye una hoja de Google Sheets mensual con presupuestos por categoría, gastos previstos, bolsas compartidas y arrastre del resto de un mes al siguiente.

**Idioma:** la interfaz, los textos, los commits y la documentación van en **español**. Los identificadores de código y los nombres de tablas y columnas van en inglés.

## Antes de tocar nada

1. Lee `docs/ROADMAP.md` y trabaja **solo en la fase indicada**. No adelantes trabajo de fases posteriores.
2. Lee la spec que corresponda en `docs/specs/`. Las specs son la fuente de verdad. Si algo no cuadra o falta, **pregunta** en vez de inventar.
3. Las reglas de cálculo están en `docs/specs/01-dominio.md`, y hay una implementación de referencia **ya validada contra el Excel real** en `docs/reference/logic.js` (con sus tests en `docs/reference/logic.test.mjs`). Pórtala y no reinventes.

## Stack

- **Frontend:** React 19 + TypeScript (strict) + Vite. CSS normal con variables (sin framework de UI).
- **Datos y autenticación:** Supabase (Postgres + Auth con email/contraseña + RLS). Cliente `@supabase/supabase-js` v2.
- **Tests:** Vitest. Playwright para los flujos e2e (fase 6).
- **PWA:** `vite-plugin-pwa`, para poder instalarla en el móvil.
- **Despliegue:** Cloudflare Pages (hosting estático, https://cuentas-4j9.pages.dev) + Supabase, ambos en plan gratuito. Ver `docs/specs/05-despliegue.md`.

## Comandos

```bash
npm install
npm run dev          # servidor local
npm test             # vitest (debe pasar SIEMPRE antes de dar una tarea por terminada)
npm run typecheck    # tsc --noEmit
npm run lint
npm run build
```

## Estructura objetivo

```
src/
  domain/        # lógica pura, sin React ni Supabase (cálculos, fechas, formato)
  data/          # repositorio: interfaz Repo + implementación Supabase + implementación en memoria (tests/demo)
  features/      # pantallas: month/, bank/, history/, settings/, auth/
  components/    # UI reutilizable (Modal, MoneyInput, ProgressBar…)
  App.tsx, main.tsx
supabase/migrations/   # SQL numerado, nunca se edita una migración ya aplicada
docs/specs/            # specs funcionales
docs/reference/        # implementación de referencia validada (NO se importa desde src)
```

## Reglas de código

- **Lógica de dominio pura** en `src/domain/`: sin efectos, 100 % testeada. La UI nunca calcula importes por su cuenta; siempre llama a `domain/`.
- **Dinero:** `number` con redondeo a 2 decimales mediante `r2()` en cada suma. Importe positivo = gasto e importe negativo = ingreso o devolución.
- **Meses** como entero `YYYYMM` (por ejemplo `202612`). Usa los helpers `ymAdd`, `ymLabel`…
- **Formato:** `es-ES`, con coma decimal y "€" detrás. Los campos de importe aceptan `12,50`, `1.234,56` y `-8`.
- Componentes React pequeños. Nada de librerías de estado globales: basta con React Query o con hooks propios + contexto. Pregunta antes de añadir dependencias.
- **Supabase:** todas las tablas tienen `user_id` con RLS. Los cambios de esquema van en una **nueva migración** `supabase/migrations/000N_descripcion.sql`.
- No guardes secretos en el repo. La URL y la anon key van en `.env.local` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`).
- **Móvil primero:** la app se usa sobre todo en el teléfono. Los botones táctiles miden al menos 44 px.

## Definición de terminado (cada tarea)

- `npm test`, `npm run typecheck` y `npm run lint` pasan.
- Si la tarea cambia cálculos, hay tests nuevos con números concretos.
- La casilla correspondiente de `docs/ROADMAP.md` queda marcada `[x]`.
- Commit pequeño en español: `feat(mes): abrir mes con recurrentes previstos`.

## Glosario (Excel → app)

| Excel | App |
|---|---|
| Base (U90) | `months.base_income` / `settings.base_income` |
| Ahorro (U89) | `months.savings` |
| Casilla B70 "ajuste mes pasado" | `months.carry_over` (resto del mes anterior) |
| Celda naranja | movimiento `status = 'previsto'` |
| Celda verde | movimiento `status = 'cobrado'` |
| Línea "(PREV)" | `remaining` calculado (presupuesto aún sin gastar) |
| "EXTRA-->" | `extra` calculado (exceso sobre el presupuesto original) |
| Bloque "Static PREV" (filas 117–133) | `month_budgets.original` |
| Bloque "Static" (filas 89–105) | `month_budgets.prevision` (ajustable durante el mes) |
| Pares con fórmulas IFS | categorías con el mismo `pool` |
| Hoja "Default" | tabla `recurring` + `categories` |
| Amarillo / morado / magenta | marcador `settings.bank_checkpoint_id` + lista de previstos (ver spec 04) |
