# Roadmap

Trabaja **una fase cada vez**. Al acabar una fase: tests en verde, la app arranca, commit, y marca las casillas. Usa `/siguiente-tarea` en Claude Code.

## Fase 0 · Proyecto base
- [x] Crear el proyecto Vite + React + TypeScript (strict) en la raíz, sin borrar `docs/`, `supabase/` ni `.claude/`.
- [x] Añadir Vitest, ESLint (+ typescript-eslint, react-hooks) y Prettier. Scripts `test`, `typecheck`, `lint`, `build`.
- [x] Estructura de carpetas de `CLAUDE.md`. Página de inicio "Cuentas" con las 4 pestañas vacías (React Router).
- [x] `vercel.json` con el rewrite de SPA (en la fase 6 se pasó a Cloudflare Pages, que no necesita configuración para la SPA). `.env.example` ya existe.

## Fase 1 · Dominio (sin UI)
- [x] Portar `docs/reference/logic.js` a `src/domain/` en TypeScript (tipos `Category`, `Movement`, `MonthBudget`, `Month`, `Summary`…).
- [x] Portar `docs/reference/seed.js` a `src/domain/seed.ts`.
- [x] Portar **todos** los tests de `docs/reference/logic.test.mjs` a Vitest. Deben pasar los casos A–E de la spec 06.

## Fase 2 · Datos
- [x] Interfaz `Repo` (spec 02) + `MemoryRepo` (en memoria; con persistencia opcional en localStorage para el "modo demo").
- [x] Tests de `MemoryRepo`: sembrar, abrir mes (arrastre del anterior), editar presupuesto, borrar mes en cascada, marcador del banco a null al borrar.
- [x] `SupabaseRepo` con `@supabase/supabase-js`. Normalizar `numeric` → `number`.
- [x] Migración `0002_open_month_rpc.sql`: función `open_month` atómica (o justificar la alternativa).
- [x] Selección automática: si hay variables `VITE_SUPABASE_*` → Supabase; si no → modo demo, con un aviso visible.

## Fase 3 · Login y primera vez
- [x] Pantalla de login + sesión persistente + cerrar sesión.
- [x] Pantalla "primera vez" con "Cargar mi configuración del Excel".

## Fase 4 · Pantalla Mes (lo más importante)
- [x] Navegación entre meses y "Abrir mes" con vista previa.
- [x] Tarjeta resumen (Real/Esperado/%, colores, cuenta principal, pendientes).
- [x] Lista de categorías con barra, remaining, EXTRA, chip de bolsa y detalle desplegable.
- [x] Editar `prevision` y `original` de una categoría en el mes.
- [x] Formulario de movimiento (crear, editar, borrar, Gasto/Ingreso, previsto/cobrado, autocompletar concepto).
- [x] Ajustes del mes: base, ahorro, arrastre, recalcular arrastre, cerrar y borrar.

## Fase 5 · Banco, Ajustes e Histórico
- [x] Pantalla Banco (spec 04): marcador, previstos pendientes con "Cobrado", apuntados después.
- [x] Ajustes: general, categorías (CRUD, desactivar), recurrentes (CRUD, huchas), copia de seguridad en JSON.
- [x] Histórico: lista de meses con resumen (carga en bloque).

## Fase 6 · Pulido y despliegue
- [x] PWA (`vite-plugin-pwa`): manifest, iconos y funcionamiento sin conexión de la interfaz.
- [x] Modo oscuro, accesibilidad básica (labels, foco, contraste) y repaso en móvil (375 px).
- [x] Tests e2e con Playwright en modo demo: abrir mes → añadir gasto → ver el resto actualizado → marcar como cobrado.
- [x] Desplegar siguiendo la spec 05 y probar en el móvil.

## Fase 7 · Ajustes de uso (diciembre 2026)
- [x] Banco: cambiar el importe de un previsto sin cobrarlo.
- [x] Mes: el original es de solo lectura; se cambia desde Ajustes y se aplica al mes actual y a los siguientes abiertos (no a los anteriores ni a los cerrados), junto con el previsto.
- [x] Formulario de movimiento: el signo del importe activa Gasto/Ingreso automáticamente.

## Fase 8 · Marcas y superhuchas (diciembre 2026)
- [x] Marca amarilla "1.º" para el primer gasto imputado del mes (`months.first_movement_id`, una por mes).
- [x] Estado "Interno" (punto azul) para ajustes y huchas que no pasan por el banco: cuenta como gastado y no sale en Banco.
- [x] Recurrentes: "Nace como" Previsto / Cobrado / Interno.
- [x] Huchas en lila y agrupadas por "superhucha" (alias) en el detalle de la categoría, con un nivel desplegable.
- [x] Migración `0004_marcas_y_superhuchas.sql`.

## Fase 9 · Categorías del mes y pago único de superhuchas (diciembre 2026)
- [x] Categorías solo para un mes (`categories.month_id`): se crean, editan y borran desde la pantalla Mes; no se copian a meses nuevos ni salen en Ajustes.
- [x] Superhucha como pago único: botón "Pagar" en su raíz en Mes (Interno o Cobrado) y una sola línea desplegable con "Cobrado" en Banco.
- [x] Migración `0005_categorias_del_mes.sql`.

## Fase 10 · Atrasos: pagos aplazados y deudas (diciembre 2026)
Spec 07. Sustituye la pestaña "Atrasos" del Excel (casilla F24) y sus hojas Mensualidades, CARLOS y BASE.
- [x] Dominio `src/domain/atrasos.ts`: resto de los aplazados, resto y avisos de una deuda, balance, `planPayments` y `replan` (3 modos), con los casos A–D de la spec 07.
- [x] Migración `0006_atrasos.sql`: `recurring.deferred`, tablas `debts` y `debt_payments` (RLS + grants), `movements.debt_payment_id` y `open_month` que lo guarde.
- [x] Repo (interfaz, `MemoryRepo` y `SupabaseRepo`): CRUD de deudas y abonos, `replanDebtPayment` atómico, copia JSON y tests.
- [x] Ajustes › Recurrentes: casilla "Pago aplazado (ya lo pagué)". En el seed, Amazon, Furbo y Crunchyroll pasan a aplazados (en Supabase se marcan a mano).
- [x] Mes: al abrir un mes entran como previstos los abonos pendientes (con su vista previa), con la sincronización movimiento ↔ abono (casos E de la spec 07).
- [x] Pantalla Atrasos (`/atrasos`, quinta pestaña): balance, aplazados, te deben / debes, detalle de la deuda, nueva deuda, "Añadir al mes" y el modal Replanificar.
- [x] Actualizar las specs 02 y 03 con lo que ha quedado (tablas, Repo y 5 pestañas).

## Fase 11 · Orden de los pagos (diciembre 2026)
- [x] Mes: botón "Reordenar" en el detalle de cada categoría con flechas ↑ ↓ (solo para ese mes; los pagos nuevos salen al final). Migración `0008_orden_movimientos.sql`: `movements.sort` y RPC `reorder_movements`.

## Fase 12 · Grupos de pagos (diciembre 2026)
- [x] Mes: botón "Agrupar" en el detalle de la categoría para juntar dos o más pagos en una línea azul con la suma, que se despliega para verlos; "Editar" para renombrar, añadir o quitar pagos y "Desagrupar". Solo visual (Banco no cambia). Migración `0009_grupos_de_pagos.sql`: `movements.pay_group`.

## Fase opcional (ideas)
- [ ] Importar el extracto de CaixaBank (CSV o Excel) y emparejarlo con los previstos.
- [ ] Gráficos en Histórico (resto por mes, gasto por categoría).
- [ ] Cron semanal (GitHub Actions) que haga ping a Supabase para evitar la pausa y guarde una copia JSON.
- [ ] Saldo acumulado de las huchas (aportaciones − retiradas).
