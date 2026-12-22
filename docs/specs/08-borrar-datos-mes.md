# 08 · Borrar los datos de un mes

Para liberar espacio en la base de datos, desde Histórico se puede borrar el detalle de un mes cerrado. El detalle queda en el PDF del mes (spec 03), y en la app queda su resumen.

## 1. Cuándo se puede
El botón **"Borrar datos"** sale en Histórico solo si:
- el mes está **cerrado**,
- **ya ha terminado**: hoy es posterior a su último día (los datos de diciembre, a partir del 1 de enero),
- y sus datos **no se han borrado ya**.

Si el mes tiene **previstos sin cobrar**, no deja borrar y dice cuántos quedan: hay que reabrir el mes y cobrarlos, arrastrarlos o borrarlos.

Pide **dos confirmaciones**. En la primera hay un enlace al PDF, porque después ya no se puede generar. No se puede deshacer.

## 2. Qué se borra y qué se conserva
| | |
|---|---|
| **Se borra** | Los movimientos del mes, sus presupuestos y sus categorías "solo este mes". |
| **Se conserva por Atrasos** | Los movimientos con `debt_payment_id`, las compensaciones K, los gastos G que cubren y los ajustes J de un ingreso I que se conserva. Ningún abono ni deuda cambia. "Me lo ha pagado" sigue funcionando en un mes posterior. |
| **Se conserva por Banco** | El marcador 🚩 y los cobrados desde su momento de cobro ("Apuntados después del marcador"). |
| **Se conservan sus categorías** | Las "solo este mes" que use un movimiento conservado. |

Lo que ya no sale: los pagos borrados en "Cambiar marcador", en las sugerencias de conceptos y en la copia JSON.

## 3. El resumen guardado (`months.snapshot`)
- `expected`, `real`, `pct` y `savings` del mes, y los **colores** (`tones`) que tenía al borrarlo.
- `categories`: nombre, grupo y **total gastado** de cada categoría con gasto distinto de 0 (para el gráfico de la fase 15; aún no se muestra).
- `jars`: lo aportado a cada hucha por los movimientos **borrados** (los conservados siguen contando por sí mismos, así que nada cuenta dos veces).

## 4. Después de borrar
- **Histórico:** misma fila con los mismos importes, el chip "solo resumen", sin enlace al mes y sin botón.
- **Mes y PDF** de ese mes: un aviso con enlace a Histórico. No se puede reabrir.
- **Meses siguientes:** el arrastre se calcula y se comprueba con el resto guardado.
- **Huchas:** el saldo suma `jars` como aportaciones de ese mes (spec 01 §7).
- **Atrasos:** los abonos de ese mes no tienen "Ver en el mes". Quitar la parte de otra persona cambia la deuda, pero no el resumen guardado.
- **Pagar con una hucha** (spec 07 §9.1): la primera cuota que cuenta tiene que ser posterior al último mes borrado, porque sus cuotas ya no están para enlazarlas.

## 5. Datos y dominio
- Migración `0020_borrar_datos_del_mes.sql`: `months.snapshot jsonb` (con `check`: solo en meses cerrados) y la RPC `purge_month(p_month, p_snapshot, p_movements)`, atómica, que vuelve a validar.
- Dominio: `src/domain/monthPurge.ts` (`canPurgeMonth`, `purgeError`, `planPurge`, `snapshotJarMovements`). Repo: `purgeMonth(id)`.

## 6. Casos de prueba
Diciembre 2026: base 2.000, ahorro 300, arrastre 0. Comida (opcional, 200/200), Casa (fijo, 500/500), Viaje (opcional, solo este mes, 0/0).
Movimientos: Alquiler 500 cobrado, Súper 150 cobrado, Hotel 80 cobrado (Viaje), Hucha 10 interno (Casa) y Cena 60 cobrada (Comida), de la que Carlos paga 30 (K −30).

| # | Caso | Resultado |
|---|---|---|
| P1 | Cerrado; hoy 31/12/2026 · 01/01/2027 | no se puede · se puede. Abierto, nunca |
| P2 | Queda un previsto | error con el número de previstos; no se borra nada |
| P3 | Borrar | fijos 510, opcionales 280 (150 + 30 + 80 + 20 sin gastar), ahorro 300, resto **910**, igual que antes; por categoría: Casa 510, Comida 180, Viaje 80 |
| P4 | Tras P3, Atrasos | Carlos sigue debiendo lo mismo; quedan la Cena y su compensación |
| P5 | Tras P3, saldo de la hucha | no cambia (10) |
| P6 | Tras P3, abrir enero | arrastre 910; "Me lo ha pagado" de Carlos en enero funciona |
| P7 | Marcador en Súper, cobrado antes que Hotel y Cena | se conservan Súper, Hotel (y la categoría Viaje) y Cena; se borra Alquiler |
| P8 | Borrar dos veces, o reabrir | error |
