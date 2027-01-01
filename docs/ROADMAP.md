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
- [x] Mes: botón «+» / «−» en la cabecera para desplegar u ocultar de una vez todas las categorías, superhuchas y grupos de pagos (si hay algo desplegado, lo oculta todo).
- [x] Banco: «Apuntados después del marcador» compara por momento de cobro (`movements.cleared_at`, migración `0017_momento_de_cobro.sql`) y no por `created_at`: un previsto creado el día 1 y cobrado el 10 cuenta desde el 10.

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

## Fase 12b · Validar pagos (diciembre 2026)
- [x] Mes: botón ✓ «Validar pagos» en la cabecera con los pagos del mes sin validar, del más antiguo al más reciente (importe, concepto y categoría, con sus colores); el ✓ los marca como validados y salen de la lista ("Deshacer" el último). No se editan ni se borran desde ahí. Migración `0011_validar_movimientos.sql`: `movements.validated`.

- [x] «Validar» sin guardar: se puede usar en cualquier momento (también con el mes cerrado) y cada vez empieza de cero con todos los pagos; lo validado solo sale de la lista de esa ronda. Migración `0016_validar_sin_guardar.sql` (quita `movements.validated`).
- [x] «Validar»: los previstos salen al final de la lista y el aviso del último validado lleva también su importe.
- [x] Al pasar un previsto a cobrado (formulario, Banco, superhucha o Atrasos), la fecha pasa a hoy si hoy cae en su mes (`chargedDate`).
- [x] Superhucha como un único pago también en «Validar» (alias, "N huchas" y la suma, p. ej. «Gaticos · 51,00 €») y pagada solo desde la raíz: en el formulario de una de sus huchas el estado no pasa a cobrado ni a interno (solo vuelve a previsto) y en Banco sus huchas ya no tienen «Cobrado» propio.

## Fase 13 · Atrasos enlazados (diciembre 2026)
Amplía la spec 07. Antes de programar, se escribe la spec con lo que falta por concretar (estados, migración y casos de prueba con números).
- [x] Spec 07: secciones nuevas "Pago por otra persona" y "Deuda pagada con una hucha", con sus casos de prueba.
- [x] Pago por otra persona: en el formulario de movimiento de Mes, enlazar un gasto a una deuda "me deben" (p. ej. 30 € de la cena de Carlos). La app crea en el mismo mes y categoría un ingreso de −30 € para que no cuente como gasto propio, suma 30 € a la deuda (abono negativo) y junta los dos pagos en un grupo azul de forma automática.
- [x] Deuda pagada con una hucha: una deuda "debo" se enlaza a una hucha (recurrente con N cuotas) y cada cuota de la hucha cuenta como abono de esa deuda.

## Fase 13b · Enlazar un pago ya hecho (diciembre 2026)
- [x] Spec 07 §11: enlazar un movimiento cobrado del Mes a un abono pendiente o a una hucha (aportación extra), con sus casos de prueba.
- [x] Dominio, migración `0014_aportacion_extra_hucha.sql`, repos y bloque "Es un pago de Atrasos o de una hucha" en el formulario de movimiento.

## Fase 13c · Borrar una deuda sin tocar los meses (diciembre 2026)
- [x] "Borrar" la deuda solo si el resto es 0 y no queda ningún abono pendiente (`canDeleteDebt`); la quita de Atrasos con sus abonos y en los meses no se borra nada: las compensaciones se quedan como movimientos normales. Migración `0015_borrar_deuda_sin_tocar_meses.sql`.

## Fase 13d · Pago por varias personas (diciembre 2026)
- [x] Spec 07 §8.6–§8.7: un gasto pagado por varias personas (una compensación y un abono por persona), con sus casos F14–F20. Dominio, repos (`setMovementCovers`), migración `0018_varias_personas.sql` (RPC `set_movement_covers`) y filas "+ Añadir otra persona" en el formulario de movimiento.

## Fase 13e · «Me lo ha pagado» (diciembre 2026)
- [x] Spec 07 §8.8–§8.9: la parte de otra persona se convierte en el pago real (en el mismo mes, la compensación pasa a cobrada; en un mes posterior, un ingreso cobrado y un ajuste interno que suman 0) y la deuda baja; con "Deshacer" y los bloqueos para que no se descuadre nada. Casos R1–R12.
- [x] Dominio `src/domain/coverRepay.ts`, migración `0019_me_lo_ha_pagado.sql` (RPC `repay_cover` y `undo_repay_cover`), repos y pantalla: «Me lo ha pagado» en el formulario del gasto y en el abono de Atrasos.

## Fase 13f · «Me lo ha pagado» con pagos parciales
Amplía la spec 07 §8.8, que de momento solo convierte la parte entera. Antes de programar, se escribe la spec con sus casos de prueba con números.
- [ ] Spec: la persona devuelve solo una parte (p. ej. 30 de los 50 €). En el mismo mes, la compensación se parte en lo pagado (cobrado) y lo que falta (interno, sigue pudiendo pagarse); en un mes posterior, el ingreso y su ajuste son por lo pagado. La deuda baja solo lo pagado. Hay que concretar varios pagos parciales de una misma parte, "Deshacer" de cada uno y los bloqueos (cambiar su parte cuando ya hay algo pagado).
- [ ] Dominio, migración (la regla de una compensación por persona y gasto, y la de una devolución por parte, dejan de valer), repos y pantalla: importe pagado en «Me lo ha pagado» (por defecto, lo que falta).

## Fase 14 · Saldo de las huchas (diciembre 2026)
- [x] Spec: saldo acumulado de cada hucha = Σ aportaciones (cuotas `cobrado` o `interno` de sus meses, más las aportaciones extra con `extra_jar_id`, spec 07 §11), dónde se muestra y casos de prueba. Las retiradas quedan para más adelante.
- [x] Migración `0013_saldo_huchas.sql` (`recurring.initial_balance`), Repo (`listJarMovements`), dominio `src/domain/jarBalance.ts` con los casos F de la spec 06 y pantalla: saldo en Ajustes › Recurrentes (con el campo "Saldo inicial") y en Mes, en la línea de cada hucha y en la de la superhucha.
- [x] El saldo vuelve a cero al empezar cada vuelta del contador, también el saldo inicial (spec 01 §7, casos F3 y F18 a F21). Sin migración.

## Fase 15 · Histórico: gráficos y exportar (diciembre 2026)
- [ ] Gráficos en Histórico, en SVG hecho a mano (sin dependencias nuevas) con los colores y el modo oscuro de la app: resto por mes y gasto por categoría.
- [x] PDF del mes cerrado, dominio (spec 03 § "PDF del mes cerrado"): `src/domain/printSheet.ts` con los bloques de cada paso (subcolumnas para nombres cortos, listas para nombres largos repetidos, superhuchas y grupos en lista, "(sigue)"), `fitColumns` y la elección de paso y escala con una `measure` inyectada. Casos PDF-1 a PDF-11.
- [x] PDF del mes cerrado, pantalla: botón "PDF" en el ⚙ de un mes cerrado, ruta `/mes/:ym/pdf` con una sola hoja A4 apaisada (resumen, leyenda, categorías en columnas y pie), medición en el DOM, aviso si baja de 6 pt, "Imprimir / Guardar PDF" y `document.title` "Cuentas AAAA-MM". CSS `@media print`, sin dependencias.
- [x] PDF también de un mes abierto: el botón "PDF" sale en el ⚙ aunque el mes no esté cerrado, y la cabecera de la hoja dice "Mes abierto" o "Mes cerrado".

## Fase 16 · Vista PC (diciembre 2026)
- [x] Mes en pantallas anchas (≥ 1024 px), spec 03 § "Mes en pantallas anchas": cabecera tipo Excel (Base, Fijos, Ahorro, Opcionales y Resumen) y, debajo, una fila con todas las tarjetas fijas y otra con todas las opcionales, con todos los pagos a la vista (sin desplegar nada) y el importe en una celda de color. Si no caben, las tarjetas se desplazan en horizontal. En el móvil no cambia nada.

## Fase 17 · Cron semanal (diciembre 2026)
- [ ] GitHub Actions con un cron semanal que hace ping a Supabase (para que el plan gratuito no lo pause) y guarda una copia JSON (la misma que `exportAll`) en un bucket **privado** de Supabase Storage. El repo es público: la copia nunca va al repo ni a los artifacts de Actions, y las credenciales van en los secretos de GitHub. Migración con el bucket y su política, y actualizar la spec 05.

## Fase 18 · Arrastrar previstos al próximo mes (diciembre 2026)
- [x] Mes: botón "Arrastrar a <mes> →" en el formulario de un previsto si el próximo mes ya está abierto (spec 03, "Formulario de movimiento"): pasa a su misma categoría o a Ajustes, con "Mes pasado" al final del concepto. Dominio `src/domain/carryMovement.ts`, sin migración.

## Fase 19 · Borrar los datos de un mes (diciembre 2026)
- [x] Histórico: botón "Borrar datos" en los meses cerrados que ya han terminado, con doble confirmación (spec 08). Borra pagos y presupuestos y conserva el resumen, el saldo de las huchas y lo que usan Banco y Atrasos. Dominio `src/domain/monthPurge.ts`, migración `0020_borrar_datos_del_mes.sql` (`months.snapshot` y RPC `purge_month`).

## Fase 20 · Pagos con fecha actual en un mes futuro (diciembre 2026)
- [x] En un mes abierto por adelantado se pueden apuntar y cobrar pagos con fecha del mes actual (spec 03, "Formulario de movimiento"); cuentan en el mes donde se apuntan. Sin migración.
- [x] «Me lo ha pagado» admite también esas fechas (spec 07 §8.8, caso R13). Migración `0021_me_lo_ha_pagado_por_adelantado.sql`.

## Fase 21 · «Ver en el mes» lleva al pago (diciembre 2026)
- [x] Desde Atrasos, "Ver en el mes" va hasta el pago en concreto y lo resalta 2 segundos (spec 03, "Ver en el mes"): en el móvil, con solo su categoría desplegada; en PC, resaltando también la tarjeta de la categoría. Sin migración.
- [x] Banco: el mismo botón en el marcador, en los previstos (también las superhuchas) y en los apuntados después del marcador (spec 04).

## Fase 22 · Mes por defecto (diciembre 2026)
- [x] La pestaña Mes abre el mes abierto más tardío, salvo que ya se estuviera viendo otro (spec 03, "Qué mes abre la pestaña Mes"). Sin migración.

## Fase 23 · Disponible sin previstos (enero 2027)
- [x] Mes: línea "Disponible sin previstos" en el resumen, en el móvil y en PC (spec 01 §3). Sin migración.
- [x] Mes: "Disponible sin presupuestar" (disponible − previsto sin cobrar) al final del resumen, en lugar de "Presupuesto sin gastar aún".

## Fase opcional (ideas)

- [ ] Importar el extracto de CaixaBank (CSV o Excel) y emparejarlo con los previstos.
- [ ] Retiradas de las huchas (saldo = aportaciones − retiradas).
