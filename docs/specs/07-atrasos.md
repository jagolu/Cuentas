# 07 · Atrasos: pagos aplazados y deudas

Sustituye la pestaña **Atrasos** del Excel y sus hojas enlazadas (**Mensualidades**, **CARLOS**, **BASE** como plantilla de persona y **DATOS** como ayuda de fechas). El objetivo es ver de un vistazo cuánto dinero está "fuera": lo que me debo a mí mismo, lo que me debe la gente y lo que debo yo. Además, los abonos de cada mes llegan solos a la pantalla Mes.

## 1. Cómo funciona el Excel (diciembre 2026)

| Hoja | Qué hace | Cifra |
|---|---|---|
| **Mensualidades** | Gastos anuales pagados de golpe (Amazon 49,90 €, Crunchyroll 59,99 €, Furbo 38,30 €) que se "devuelven" en 12 cuotas: `ROUNDUP(total / 12, 2)`. Una cuota cuenta como PAGADA si su mes es ≤ hoy. `Resto = Σ cuotas POR PAGAR`. | Amazon 0 (12/12) · Crunchy 25 (7/12) · Furbo 25,60 (4/12) → **50,60** |
| **CARLOS** | Me debe 600 €. Abonos por mes con importe variable: 20, 300 ("Se lo perdono"), 40, −30 ("Regalo carlos cumple"), y 270 planificados en 06/27. `Pagado = Σ abonos con mes ≤ hoy`; `Resto = Total − Pagado`. | 600 − 330 = **270** |
| **BASE** | Plantilla de persona: 140 € a 10 €/mes. `Resto = Σ por pagar`. | 20 |
| **DATOS** | Textos "MM/AA" para las columnas de fecha. | — |
| **Atrasos** | Columna izquierda (a mi favor): Mensualidades 50,60 + Carlos 270 + "piudufu ana" 56 (a mano). Columna derecha (en contra): "Prestamo cesar" −250. **F24 = Σ izquierda + Σ derecha.** | **126,60** |

Fallos del Excel que la app corrige:
- El estado PAGADO depende solo de la fecha, así que un abono que no llega cuenta como pagado igualmente.
- "Al mes → 12,59" está escrito a mano. La suma real de las cuotas es 4,16 + 5 + 3,20 = **12,36**.
- Cada persona necesita una hoja copiada de BASE, y las fórmulas de resto no son iguales (CARLOS usa `Total − Pagado` y BASE usa `Σ por pagar`).

## 2. Conceptos

- **Pago aplazado** ("préstamo a mí mismo"): un **recurrente con cuotas** que lleva la marca `deferred`. Ya lo pagué entero y me lo voy cobrando en cuotas, en la categoría que tenga (p. ej. Mensualidades opcionales). Es lo contrario de una hucha normal, que ahorra **antes** de pagar. No se crea ninguna tabla nueva: los meses siguen recibiendo la cuota como hasta ahora.
- **Deuda**: dinero entre otra persona y yo, con un sentido:
  - `me_deben` (Carlos, Ana): está a mi favor y suma en el balance.
  - `debo` (César): está en mi contra y resta.
- **Abono**: un pago parcial de una deuda en un mes (`ym`) con un importe y un estado:
  - `pendiente`: planificado y todavía sin pagar. Si su mes ya pasó, se muestra como **atrasado**.
  - `pagado`: se pagó de verdad. Se marca a mano o sale solo del movimiento del mes (§5).
  - `perdonado`: cuenta como pagado pero no mueve dinero, como "Se lo perdono" en el Excel.
- Un abono con importe negativo **aumenta** la deuda, como el −30 "Regalo carlos cumple". Se permite.

## 3. Cálculos (`src/domain/atrasos.ts`, puro y con tests)

`ym` es el **mes natural actual** (por ejemplo, 202612 a 4 de diciembre de 2026), y no el mes que se está viendo.

**Pago aplazado** (solo los recurrentes con `deferred` y `active`, con `installments` y `start_ym`):
- `k = installmentNumber(ym, start_ym, N)`. La cuota del mes actual ya cuenta como aplicada, igual que en el Excel (día 1 ≤ hoy).
- Si `ym < start_ym`, no ha empezado y quedan las N cuotas.
- `resto = r2(amount × (N − k))`. Al llegar a N/N el resto es 0. Si el recurrente vuelve a empezar el ciclo (como una renovación anual), vuelve a salir.
- `total = r2(amount × N)` y `alMes = Σ amount` de los aplazados activos.

**Deuda:**
- `pagado = Σ importe` de los abonos `pagado` o `perdonado`.
- `resto = r2(total − pagado)` (la fórmula de CARLOS).
- `planificado = Σ importe` de los abonos `pendiente`. Si `planificado ≠ resto`, se avisa: "Faltan X € por planificar" o "Sobran X € planificados".
- `atrasado = Σ importe` de los abonos `pendiente` con `ym <` el mes actual.

**Balance** (la casilla F24):
`balance = r2(Σ resto aplazados + Σ resto me_deben − Σ resto debo)`. Si es positivo, está "a tu favor"; si es negativo, "debes".

**Planificar cuotas:** `planPayments(importe, cuota, startYm)` crea `ceil(importe / cuota)` abonos `pendiente` en meses consecutivos. El último recoge lo que falte para que la suma sea exactamente `importe`. Ejemplo: 140 a 10 €/mes dan 14 abonos de 10 €, y 100 a 30 €/mes dan 30, 30, 30 y 10.

**Replanificar** (`replan(abonos, abonoId, pagadoReal, modo)`), cuando alguien no paga o paga menos:
- El abono pasa a `pagado` con `pagadoReal` (0 si no pagó nada) y la diferencia `d = planificado − pagadoReal` se recoloca de una de estas formas (se elige en un diálogo):
  1. **Mes extra al final:** se crea un abono `pendiente` de `d` en el mes siguiente al último abono de la deuda.
  2. **Repartir en los meses restantes:** `d` se suma a partes iguales (con `r2`) a los abonos `pendiente` posteriores, y el último recoge los céntimos que sobren. Si no hay ninguno posterior, se hace lo mismo que en el modo 1.
  3. **Perdonar la diferencia:** se crea un abono `perdonado` de `d` en el mismo mes.
- Si `pagadoReal > planificado`, el exceso se descuenta de los pendientes posteriores, empezando por el último, sin dejar ninguno en negativo; los que llegan a 0 se borran.

## 4. Datos (migración `0006_atrasos.sql`)

| Tabla / cambio | Campos | Notas |
|---|---|---|
| `recurring.deferred` | `boolean not null default false` | Solo tiene sentido con `installments`. |
| `debts` | `id`, `user_id`, `name`, `direction` (`me_deben`/`debo`), `total numeric(12,2)`, `category_id` (FK `categories`, nullable, `on delete set null`), `note`, `closed boolean default false`, `sort`, `created_at` | `category_id` es la categoría en la que entran sus abonos en el Mes. Sin categoría, no entran. |
| `debt_payments` | `id`, `user_id`, `debt_id` (FK, `on delete cascade`), `ym int`, `amount numeric(12,2)`, `status` (`pendiente`/`pagado`/`perdonado`), `concept`, `created_at` | |
| `movements.debt_payment_id` | FK `debt_payments`, nullable, `on delete set null` | Une el movimiento del mes con su abono. |
| `open_month` | `create or replace` con la misma firma, que lea también `debt_payment_id` de cada movimiento | No se edita la 0002. |

Todas las tablas nuevas llevan RLS `own_rows` y `grant select, insert, update, delete … to authenticated`. La copia JSON (`exportAll`) incluye `debts` y `debt_payments`.

**Repo** (añadir a la interfaz, con implementación en `MemoryRepo` y `SupabaseRepo`):
```ts
listDebts(): Promise<Debt[]>; saveDebt(d): Promise<string>; deleteDebt(id): Promise<void>;
listDebtPayments(): Promise<DebtPayment[]>;            // todos, en una sola consulta
saveDebtPayment(p): Promise<string>; deleteDebtPayment(id): Promise<void>;
replanDebtPayment(id, paidAmount, mode): Promise<void>; // aplica domain/replan de forma atómica
```

## 5. Relación con la pantalla Mes

- **Pagos aplazados:** no cambia nada. La cuota sigue entrando como recurrente (`Furbo (4/12)`).
- **Abonos al abrir un mes:** `planNewMonth` añade un movimiento `previsto` por cada abono `pendiente` de ese `ym` cuya deuda tenga `category_id` y no esté cerrada.
  - Importe: **negativo (ingreso)** si `me_deben` y **positivo (gasto)** si `debo`.
  - Concepto: `"<nombre> (abono)"`, o el `concept` del abono si lo tiene.
  - Lleva `debt_payment_id`. Sale en la vista previa de "Abrir mes" junto a los recurrentes.
- **Meses ya abiertos:** los abonos de un mes abierto (no cerrado) sin movimiento tienen un botón **"Añadir al mes"** en la pestaña Atrasos. Al crear o replanificar abonos que caen en meses abiertos, la app lo ofrece para todos a la vez.
- **Sincronización** (en el Repo, al guardar un movimiento con `debt_payment_id`):
  - Si pasa a `cobrado` o `interno`, el abono pasa a `pagado` con importe `|amount|`. Si ese importe es **menor** que lo planificado, aparece el diálogo de replanificar (§3) con `pagadoReal` ya rellenado.
  - Si se cambia el importe de un previsto ("Importe" en Banco), se actualiza el importe del abono `pendiente`.
  - Si se borra el movimiento, el abono sigue `pendiente` y vuelve a ofrecer "Añadir al mes".
  - Al replanificar, los abonos pendientes que ya tienen movimiento `previsto` actualizan también su importe, o lo borran si el abono desaparece.
- Marcar un abono como `pagado` a mano en Atrasos, con un movimiento `previsto` enlazado, pasa ese movimiento a `cobrado` con el mismo importe.

## 6. Pantalla Atrasos (`/atrasos`)

Quinta pestaña en la navegación inferior: **Mes · Banco · Atrasos · Histórico · Ajustes**. Cada una sigue midiendo al menos 44 px de alto (a 375 px salen 75 px de ancho por pestaña).

```
┌ Balance ───────────────────────────────────┐
│            +126,60 €  a tu favor            │
│ Aplazados 50,60 · Te deben 326,00 · Debes 250,00 │
└────────────────────────────────────────────┘
Pagos aplazados · 12,36 €/mes
  Crunchyroll      7/12 · 5,00 €/mes      25,00 €
  Furbo            4/12 · 3,20 €/mes      25,60 €
  Amazon          12/12 · 4,16 €/mes       0,00 €
Te deben
  Carlos   ▓▓▓▓▓▓░░░░  330/600            270,00 €
  Ana      sin abonos                       56,00 €
Debes
  César    sin abonos                      250,00 €
[+ Nueva deuda]
```

- **Pagos aplazados:** solo lectura. Al tocar uno se abre su formulario en Ajustes › Recurrentes. Los que tienen resto 0 van al final y en gris.
- **Fila de deuda:** nombre, barra de pagado sobre total, resto a la derecha y la etiqueta roja **"atrasado X €"** si tiene pendientes de meses pasados. Al tocarla se abre el detalle.
- **Detalle de deuda:** total, sentido, categoría del Mes, nota y avisos de §3 (por planificar o atrasado). Debajo, la lista de abonos por mes con un chip de estado (pendiente naranja, atrasado rojo, pagado verde, perdonado gris) y un 🔗 si tiene movimiento. Cada abono tiene:
  - **"Pagado"**: importe real (por defecto el planificado). Si es menor, abre Replanificar.
  - **"No ha pagado"**: abre Replanificar con `pagadoReal = 0`.
  - "Perdonar", "Editar" (mes, importe, concepto), "Borrar" (si tiene previsto, pregunta si se borra también) y "Añadir al mes".
  - Botones de la deuda: **"+ Abono"**, **"Planificar cuotas"** (cuota y mes de inicio para lo que queda por planificar), "Editar", "Cerrar" (si el resto es 0; las cerradas van a un desplegable "Saldadas") y "Borrar" (con confirmación; los movimientos enlazados se quedan en sus meses).
- **Nueva deuda:** nombre, sentido ("Me deben" por defecto / "Debo"), total, categoría para el Mes (opcional; sugerencia: ninguna) y, opcionalmente, "Planificar cuotas" en el mismo formulario.
- **Replanificar** (modal): "Ha pagado [X] de Y €. Quedan Z €:" con las opciones *Mes extra al final* (por defecto), *Repartir en los N meses restantes* y *Perdonar*. Antes de confirmar, se ve cómo quedan los abonos.

En **Ajustes › Recurrentes**, el bloque "Es hucha o anualidad" gana la casilla **"Pago aplazado (ya lo pagué)"**.

## 7. Casos de prueba (diciembre 2026, `ym = 202612`)

| # | Datos | Resultado |
|---|---|---|
| A1 | Aplazados del seed con `deferred`: Amazon 4,16×12 desde 202601, Crunchyroll 5×12 desde 202606, Furbo 3,20×12 desde 202609 | Restos 0 / 25 / 25,60 → **50,60**. `alMes` = **12,36** |
| A2 | Furbo en 202608 (antes de empezar) | resto 38,40 (12 cuotas) |
| A3 | Amazon en 202701 (empieza un ciclo nuevo, 1/12) | resto 45,76 (11 × 4,16) |
| B1 | Carlos `me_deben` 600: pagado 20 (202512), perdonado 300 (202601), pagado 40 (202602), pagado −30 (202607), pendiente 270 (202706) | pagado 330, **resto 270**, planificado 270, sin aviso |
| B2 | Plantilla BASE: 140, `planPayments(140, 10, 202601)` y pagados los 12 primeros | 14 abonos; resto 20 |
| C1 | Carlos (B1) + Ana `me_deben` 56 + César `debo` 250 + aplazados (A1) | **balance 126,60** (F24) |
| D1 | Deuda 60: pendientes 20 en 202612, 202701 y 202702. "No ha pagado" en 202612 → *Mes extra* | 202612 pagado 0; nuevo pendiente 20 en 202703; resto 60 |
| D2 | Igual que D1 → *Repartir* | 202701 = 30, 202702 = 30 |
| D3 | Igual que D1, pero pagó 10 de 20 → *Repartir* (10 entre 2) | 202701 = 25, 202702 = 25; resto 50 |
| D4 | Deuda 100 con 4 pendientes de 25; no paga el primero → *Repartir* 25 entre 3 | 33,33 · 33,33 · 33,34 |
| D5 | Igual que D1 → *Perdonar* | 202612 pagado 0 + perdonado 20; resto 40 |
| E1 | Abrir 202701 con Carlos (categoría "Ajustes") y un pendiente de 50 en 202701 | movimiento previsto −50 "Carlos (abono)" con `debt_payment_id` |
| E2 | Ese previsto pasa a cobrado por −30 | abono pagado 30 y se ofrece replanificar los 20 que faltan |
| E3 | César `debo` con abono 50 en 202701 | previsto **+50** (gasto) |
