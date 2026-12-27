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
- Marcar un abono como `pagado` a mano en Atrasos, con un movimiento `previsto` enlazado, pasa ese movimiento a `cobrado` con el mismo importe y, si su mes no ha pasado, con la fecha de hoy.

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
  - Botones de la deuda: **"+ Abono"**, **"Planificar cuotas"** (cuota y mes de inicio para lo que queda por planificar), "Editar", "Cerrar" (si el resto es 0; las cerradas van a un desplegable "Saldadas") y "Borrar".
  - **"Borrar" la deuda** solo se puede si el resto es 0 y no queda ningún abono pendiente; si no, el botón sale desactivado con el aviso *"Solo se puede borrar cuando el resto es 0 y no queda ningún abono pendiente."*. Pide confirmación y quita la deuda y sus abonos **solo de Atrasos**: en los meses no se borra ni cambia **nada**. Sus movimientos (previstos, cobrados, cuotas de hucha, gastos G y compensaciones K) se quedan como están, solo sin enlace (`debt_payment_id` = null y, las K, también `covers_movement_id` = null).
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

---

# Ampliación (fase 13): atrasos enlazados

Las dos secciones siguientes unen las deudas con lo que pasa en el Mes y en las huchas, para no tener que apuntar lo mismo dos veces. Todo lo de §1–§7 sigue igual salvo donde se dice lo contrario. Los cambios de esquema de §8 van en la migración **`0010_atrasos_enlazados.sql`**, y los de §9 en **`0012_deuda_con_hucha.sql`** (la 0010 ya estaba aplicada cuando se hizo §9).

## 8. Pago por otra persona

Pago algo que es (en todo o en parte) de otra persona, por ejemplo una cena de 60 € en la que 30 € son de Carlos. El gasto pasa por mi banco entero, pero solo la parte mía debe contar como gasto propio, y lo de Carlos se suma a lo que me debe. Hasta ahora había que apuntar a mano un ingreso y un abono negativo (como el −30 "Regalo carlos cumple" del Excel).

### 8.1 Qué crea la app

Al enlazar un gasto **G** (importe > 0) a una deuda `me_deben` con una parte **X** (0 < X ≤ G):

| Qué | Valores |
|---|---|
| **Compensación K** (movimiento nuevo) | Mismo mes, misma categoría y misma fecha que G. Importe **−X** (ingreso), estado **`interno`** (no pasa por el banco), concepto `"<nombre> (su parte)"` (p. ej. "Carlos (su parte)"). `covers_movement_id = G.id` y `debt_payment_id = A.id`. |
| **Abono A** (de la deuda) | `ym` del mes de G, importe **−X** (aumenta la deuda), estado **`pagado` desde el principio**, aunque G siga previsto. Concepto: el de G (p. ej. "Cena"). |
| **Grupo de pagos** | G y K se juntan en un grupo azul llamado `"<concepto de G> · <nombre>"` (p. ej. "Cena · Carlos", recortado a 60 caracteres; si ya existe un grupo con ese nombre en la categoría, se añade " (2)", " (3)"…). Si G ya estaba en un grupo, K entra en ese mismo grupo. La línea suma G + K (60 − 30 = 30). |

Consecuencias, sin tocar ningún cálculo de `domain/budget`:
- La categoría cuenta solo mi parte: `spent` sube G − X.
- **Banco:** G sale como cualquier gasto (si está previsto, entre los pendientes). K es `interno`, así que no sale nunca.
- **Deuda:** `pagado` baja X, así que el **resto sube X**. Como lo planificado no cambia, aparece el aviso "Faltan X € por planificar" (es correcto: ahora me debe más de lo que tengo planificado).
- La `category_id` de la deuda no interviene: K va siempre en la categoría de G.

### 8.2 Formulario de movimiento (Mes)

- Bloque **"Lo pagué por otra persona"** (casilla), visible solo si el movimiento es un **gasto** (importe > 0), no es una cuota de hucha (recurrente con `installments`), no está ya enlazado a un abono (`debt_payment_id` nulo), no es una compensación y el mes no está cerrado.
- Al marcarla aparecen **"Quién"** (las deudas `me_deben`: primero las abiertas y luego, en un apartado "Saldadas", las cerradas, y al final **"+ Nueva persona…"**) y **"Su parte"** (campo de importe; por defecto, el importe entero del gasto). Si solo hay una deuda abierta, sale elegida; si no hay ninguna, sale elegida "+ Nueva persona…".
- **"+ Nueva persona…"** muestra el campo **"Nombre"**. Al guardar se crea la deuda: `me_deben`, **total 0** (lo que me debe es solo su parte, que entra como abono negativo), sin categoría, sin nota y al final de la lista. Si el enlace falla, la deuda recién creada se borra. Errores: sin nombre → *"Escribe su nombre."*; nombre de una deuda `me_deben` que ya existe → *"Ya hay una deuda con ese nombre: elígela en la lista."*; de una `debo` → *"Ya hay una deuda con ese nombre."*.
- En Atrasos, **editar** una deuda acepta total 0 (para poder tocar las que nacen así); solo un total negativo da error (*"El total no puede ser negativo."*). Al crearla desde Atrasos el total sigue teniendo que ser mayor que 0.
- Si se elige una deuda **cerrada**, al guardar se reabre (`closed = false`).
- Errores: "Su parte" ≤ 0 → *"La parte tiene que ser mayor que 0."*; mayor que el gasto → *"No puede ser mayor que el gasto (60,00 €)."*; sin deuda → *"Elige quién te lo debe."*.

### 8.3 Cambios después de enlazar (sincronización en el Repo, atómica)

| Acción | Resultado |
|---|---|
| Editar G: importe, fecha o estado | K toma la fecha de G. X no cambia; si el importe nuevo de G es menor que X, no se guarda: *"Su parte (30,00 €) es mayor que el gasto."*. El estado de G no afecta a K ni a A. |
| Editar G: cambiar "Su parte" | K pasa a −X' y A a −X'. |
| Editar G: cambiar "Quién" | A pasa a la otra deuda (`debt_id`) y K cambia de concepto. El grupo se queda con su nombre. |
| Editar G: cambiar de categoría | K se va con G a la nueva categoría y **siguen agrupados** (excepción a la regla general de que un pago que cambia de categoría sale de su grupo). Los dos toman el `sort` del final. |
| Editar G: pasa a ingreso (importe ≤ 0) | No se guarda: *"Un ingreso no se puede pagar por otra persona; quita antes el enlace."*. |
| Desmarcar la casilla (**"Quitar enlace"**, con confirmación) | Se borran K y A; G se queda como estaba. Si el grupo se queda solo con G y lo creó el enlace, G vuelve a ser suelto (`pay_group` null). |
| **Borrar G** | Se borran también K y A: la deuda vuelve a como estaba. La confirmación lo dice: *"También se quitará la parte de Carlos (30,00 €) de lo que te debe."*. |
| Tocar K en el Mes | No se edita por separado: abre el formulario de G. K lleva un 🔗 con el nombre de la deuda. |
| En Atrasos, el abono A | Sale como `pagado` con 🔗 y el texto "pagado por ti · <fecha de G>". Solo tiene **"Ver en el mes"** (abre el mes y resalta K, spec 03 § "Ver en el mes") y **"Borrar"** (= Quitar enlace). No tiene Pagado, No ha pagado, Perdonar, Editar ni Replanificar. |
| **Borrar la deuda** | Solo con resto 0 y sin abonos pendientes (§6). Se borran sus abonos, pero **en los meses no se borra nada**: G y K se quedan; K pasa a ser un movimiento normal (`covers_movement_id` y `debt_payment_id` a null) y deja de abrir el formulario de G. |
| Borrar el mes | Se borran G y K en cascada, como cualquier movimiento, y también los abonos A de ese mes que venían de una compensación. |

### 8.4 Datos y dominio

- `movements.covers_movement_id uuid` → FK `movements(id)` **`on delete cascade`**, con `check (covers_movement_id <> id)`. Solo lo tienen las compensaciones, y siempre junto a un `debt_payment_id`.
- El borrado del abono A al borrar G o K, y el de K al borrar un abono suelto, lo hacen triggers de la 0010 (`movements_cover_delete_payment` y `debt_payments_delete_cover`); otro trigger (`movements_cover_follow`) lleva K detrás de G al cambiar fecha o categoría. Al borrar la deuda, el trigger `debts_keep_covers` de la 0015 quita antes `covers_movement_id` a sus K, para que no se borren. `MemoryRepo` imita lo mismo.
- Crear, cambiar y quitar el enlace son una sola operación atómica: `Repo.setMovementCovers(gastoId, [{ debt_id, amount }, …])` (antes `setMovementCover`, ver §8.6), que en Supabase llama a la RPC `set_movement_covers` de la 0018 (antes `set_movement_cover` de la 0010). El formulario usa `data/saveMovementWithCover`, que guarda el gasto y el enlace en el orden que hace válido cada paso.
- La sincronización de §5 no se aplica a las compensaciones: su abono ya nace `pagado`.
- Dominio puro (`src/domain/atrasos.ts` o un fichero nuevo, con tests): validación de la parte, nombre del grupo y el plan de cambios (K, A y `pay_group`) de cada acción de §8.3.
- `exportAll` incluye la columna nueva sin más.

### 8.5 Casos de prueba (`ym = 202612`; Carlos como en B1: pagado 330, resto 270, planificado 270)

| # | Datos | Resultado |
|---|---|---|
| F1 | "Comer fuera / basura" (previsto 100) sin más pagos. Gasto "Cena" 60 `cobrado`; se enlaza a Carlos con su parte 30 | K = −30 `interno` "Carlos (su parte)"; grupo "Cena · Carlos" que suma 30; la categoría tiene `spent` 30 y `remaining` 70. A = −30 `pagado` en 202612 "Cena". Carlos: pagado 300, **resto 300**, aviso "Faltan 30 € por planificar". Balance de C1: 126,60 → **156,60** |
| F2 | Como F1, dejando su parte por defecto (60) | K = −60; `spent` 0; Carlos resto 330 |
| F3 | Su parte 70 con gasto 60; su parte 0 | No se guarda; errores de §8.2 |
| F4 | Tras F1, "Su parte" pasa a 25 | K = −25, A = −25; Carlos resto 295; `spent` 35 |
| F5 | Tras F1, el gasto baja a 20 | No se guarda: "Su parte (30,00 €) es mayor que el gasto." |
| F6 | Tras F1, se borra G | Se borran K y A; Carlos resto 270; balance 126,60 |
| F7 | Tras F1, "Quitar enlace" | G 60 se queda suelto (`pay_group` null); K y A borrados; `spent` 60 |
| F8 | Como F1, pero G `previsto` | Banco: G entre los pendientes, K no sale; `pendingTotal` 60; A ya `pagado` |
| F9 | Tras F1, G pasa a "Javi otros" | K pasa también a "Javi otros" y siguen en el grupo "Cena · Carlos" |
| F10 | Tras F1, se borra la deuda Carlos | Se borran sus abonos; G 60 y K −30 se quedan (K sin enlace); `spent` sigue en 30 y el resumen del mes no cambia. Borrar después otro abono u otro gasto no borra esa K |
| F11 | Carlos cerrada (resto 0) y se enlaza un gasto de 15 | Carlos se reabre; resto 15 |
| F12 | Sin deudas; cena 60 con "+ Nueva persona…" «Lucía» y su parte 30 | Deuda Lucía `me_deben`, total 0, sin categoría; abono −30 `pagado`; **resto 30**; grupo "Cena · Lucía" |
| F13 | Como F12, pero su parte 70 | No se guarda nada: ni el enlace ni la deuda Lucía |

### 8.6 Varias personas (fase 13d)

Un mismo gasto puede ser de varias personas a la vez, por ejemplo una cena de 90 € en la que Carlos me debe 30 € y Ana 20 €. Todo lo de §8.1–§8.4 se aplica **a cada persona por separado**:

- G tiene **una compensación K y un abono A por persona** (deuda). No se puede repetir persona en el mismo gasto. La suma de las partes **Σ X** no puede pasar de G; mi parte es **G − Σ X**.
- **Formulario:** dentro del bloque "Lo pagué por otra persona", una fila por persona con **"Quién"**, **"Nombre"** (si es "+ Nueva persona…") y **"Su parte"**, y debajo el botón **"+ Añadir otra persona"**. Cada fila, si hay más de una, tiene **"Quitar"**. La primera fila sale como en §8.2 (su parte = el gasto entero). Una fila añadida sale con "Quién" vacío (o "+ Nueva persona…" si no hay ninguna deuda "me deben") y con su parte = lo que queda sin repartir (G − Σ X), si es mayor que 0; si no, vacía. Con más de una fila se ve **"Tu parte: X €"** (G − Σ X).
- **Errores**, además de los de §8.2 en cada fila: la misma deuda en dos filas, o dos personas nuevas con el mismo nombre → *"Esa persona ya está en la lista."*; Σ X mayor que G → *"Entre todos no puede pasar del gasto (90,00 €)."*. Si es el gasto el que baja y las partes no cambian → *"Sus partes (50,00 €) suman más que el gasto."* (con una sola persona sigue el mensaje de §8.3). Las personas nuevas se crean al guardar; si algo falla, se borran todas las que se crearon.
- **Grupo:** al crearlo se llama `"<concepto de G> · <nombres>"`, con los nombres en el orden de las filas unidos con ", " y " y " (p. ej. "Cena · Carlos y Ana", "Cena · Carlos, Ana y Lucía"), con las mismas reglas de recorte y " (2)" de §8.1. Si G ya estaba en un grupo, todas las K entran en ese. Añadir o quitar personas después no cambia el nombre del grupo.
- **Cambios** (atómicos, en una sola operación): una persona que sigue → su K y su A toman la parte nueva; una persona añadida → K y A nuevos en el grupo de G; una persona quitada → se borran su K y su A. Si no queda ninguna es "Quitar enlace" (§8.3), con la confirmación que nombra a todas.
- **Borrar G** borra todas sus K y A. La confirmación las nombra: *"También se quitará de lo que te deben la parte de Carlos (30,00 €) y la de Ana (20,00 €)."*.
- **En Atrasos**, "Borrar" el abono A de una persona quita solo su parte (su K y su A); las demás personas siguen enlazadas. Si no queda ninguna, G sale del grupo como en "Quitar enlace".
- **Datos:** el esquema no cambia (`covers_movement_id` ya admitía varias K por gasto). `Repo.setMovementCovers(gastoId, [{ debt_id, amount }, …])` sustituye a `setMovementCover` (lista vacía = quitar el enlace) y en Supabase llama a la RPC nueva `set_movement_covers(p_movement, p_covers, p_group)` de **`0018_varias_personas.sql`**, que empareja las K que ya había por deuda. `data/saveMovementWithCover` recibe la lista y usa la suma de las partes para decidir el orden de guardado.

### 8.7 Casos de prueba: varias personas (`ym = 202612`; Carlos como en B1 y Ana como en C1, sin abonos)

| # | Datos | Resultado |
|---|---|---|
| F14 | "Comer fuera / basura" (previsto 100). Gasto "Cena" 90 `cobrado`, enlazado a Carlos 30 y Ana 20 | K −30 "Carlos (su parte)" y K −20 "Ana (su parte)", `interno`; grupo "Cena · Carlos y Ana" que suma 40; `spent` 40, `remaining` 60. Abonos −30 (Carlos) y −20 (Ana), `pagado`, concepto "Cena". Carlos resto 300; Ana resto 76; balance de C1: 126,60 → **176,60** |
| F15 | Como F14, con Carlos 60 y Ana 40; o con Carlos en dos filas | No se guarda: "Entre todos no puede pasar del gasto (90,00 €)." / "Esa persona ya está en la lista." |
| F16 | Tras F14, se quita a Ana (Carlos sigue con 30) | Se borran la K y el abono de Ana; G y la K de Carlos siguen en "Cena · Carlos y Ana"; `spent` 60; Ana resto 56 |
| F17 | Tras F14, el gasto baja a 45 sin tocar las partes | No se guarda: "Sus partes (50,00 €) suman más que el gasto." |
| F18 | Tras F14, en Atrasos se borra el abono de Carlos | Igual que quitar a Carlos: `spent` 70; Carlos resto 270; Ana sigue con su K −20 |
| F19 | Tras F14, se borra G | Se borran las dos K y los dos abonos; balance 126,60 |
| F20 | Sin deudas; cena 90 con dos personas nuevas «Lucía» 30 y «Marta» 30 | Dos deudas `me_deben` (total 0) con resto 30 cada una; grupo "Cena · Lucía y Marta"; `spent` 30. Si el enlace falla, no se queda ninguna de las dos |

### 8.8 «Me lo ha pagado» (fase 13e)

La compensación K ya cuenta la parte de Carlos como si me la hubiera devuelto: en los cálculos, `interno` es igual que `cobrado`. Cuando Carlos me paga de verdad, apuntar además un ingreso suyo (y enlazarlo a un abono, §11) cuenta ese dinero **dos veces**: el mes sale con X € de más. «Me lo ha pagado» convierte la parte en el pago real, sin tocar ningún total del mes del gasto.

**Qué hace**, según el mes de la **fecha del pago** (por defecto, hoy):

| Caso | Movimientos | Atrasos |
|---|---|---|
| **Mismo mes que G** | K pasa de `interno` a **`cobrado`** con la fecha del pago (sale en Banco y se pone verde). Sigue siendo la compensación de G, en su grupo. El mes no cambia (−X sigue ahí). | Abono nuevo **R**: +X, `pagado`, `ym` del mes, concepto el de G, `repays_payment_id = A`. La deuda vuelve a como estaba antes de G. |
| **Mes posterior** (p. ej. cena en diciembre, pago el 5 de enero) | El mes de G **no cambia** (K sigue `interno`; vale aunque esté cerrado). En el mes del pago se crean dos movimientos que **suman 0**, en la misma categoría y en un grupo azul nuevo `"<concepto de G> · <nombre> te lo pagó"` (reglas de recorte y " (2)" de §8.1): el ingreso real **I** (−X, `cobrado`, fecha del pago, concepto `"<nombre> (devuelve su parte)"`, `debt_payment_id = R`) y el ajuste **J** (+X, `interno`, misma fecha, concepto `"Ya contado en <mes de G>"`, `offsets_movement_id = I`). | Igual: R con el `ym` del mes del pago. |

**Mes de G abierto por adelantado** (spec 03): si G está en enero y me paga el 24 de diciembre, es el caso "mismo mes": K sigue en enero y pasa a `cobrado` con fecha 24/12, R es de enero y diciembre no se toca (vale aunque esté cerrado). Se admiten fechas desde el día 1 del mes actual o del mes de la fecha de G, el que sea anterior.

Por qué cuadra el caso posterior: diciembre ya contó la parte de Carlos como devuelta (K), así que su resto, y el arrastre a enero, llevan X € que todavía no estaban en el banco. En enero el banco recibe esos X €; I los apunta y J evita que vuelvan a contar como ingreso. Enero suma 0 y su resumen no cambia.

**Categoría** de I y J: la de G. Si es una categoría solo de su mes (`month_id`), hay que elegir otra (*"Elige una categoría."*). Tienen que ir **juntos** en la misma: con −X en una y +X en otra, el mes sumaría 0 pero se falsearían el «queda», el EXTRA y las bolsas.

**Solo el pago completo**: «Me lo ha pagado» convierte la parte entera (X). Los pagos parciales quedan fuera de alcance.

**Errores** de la fecha del pago: anterior al mes de G → *"No puede ser antes de diciembre 2026, el mes del gasto."* (o, si G está en un mes abierto por adelantado, *"No puede ser antes de diciembre 2026."*); su mes no está abierto → *"Abre antes febrero 2027."*; su mes está cerrado → *"diciembre 2026 está cerrado."*; la parte ya está pagada → *"Carlos ya te pagó su parte."*.

**Dónde está:**
- **Mes**, en el formulario de G (mes abierto): en el bloque "Lo pagué por otra persona", cada persona ya guardada tiene **"Me lo ha pagado"**, que despliega la fecha del pago (y la categoría, si es otro mes) con lo que va a pasar: *"«Carlos (su parte)» pasará a cobrado el 21/12. Carlos dejará de deberte 50,00 €."* o *"En enero 2027 se apuntarán un ingreso de 50,00 € y un ajuste interno de +50,00 €, que suman 0: diciembre 2026 no cambia. Carlos dejará de deberte 50,00 €."*. Hecho, la fila dice *"Te lo pagó · 21/12"* (o *"· enero 2027"*), su persona y su parte no se pueden cambiar, y tiene **"Deshacer"**.
- **Atrasos**, en el abono A (sirve también con el mes de G cerrado): **"Me lo ha pagado"** con lo mismo; hecho, A dice *"te lo pagó · 21/12"* y tiene **"Deshacer"** en vez de "Borrar". El abono R sale `pagado` con 🔗, el texto *"te pagó su parte · 21/12"*, "Ver en el mes" (resalta I o, si se pagó en el mismo mes, K) y "Deshacer" (sin Editar ni Borrar).
- **Mes**, al tocar J se abre I. El formulario de I sale en solo lectura con *"Es lo que te devolvió Carlos de «Cena» (diciembre 2026). Va junto a «Ya contado en diciembre 2026» y suman 0."* y **"Deshacer"**.

**Deshacer** (solo si el mes donde se apuntó el pago no está cerrado; si no: *"enero 2027 está cerrado."*): se borra R; en el mismo mes, K vuelve a `interno` con la fecha de G; en un mes posterior, se borran I y J. La deuda vuelve a deber X.

**Mientras esté pagada** (para que no se descuadre nada):

| Acción | Resultado |
|---|---|
| Borrar G, quitar a esa persona, cambiar su parte o "Borrar" A en Atrasos | No se guarda: *"Carlos ya te pagó su parte: deshaz antes «Me lo ha pagado»."*. Las demás personas del gasto se pueden cambiar o quitar. |
| Editar G: importe (sin bajar de las partes), concepto, estado o categoría | Como siempre. En el mismo mes, K ya no toma la fecha de G (tiene la del pago); sí la categoría. |
| Editar I o J: importe, categoría, estado o mes | No se guarda: *"Es la devolución de una parte: no se cambia aquí; usa «Deshacer»."*. |
| Borrar J | No se puede: *"El ajuste va con su ingreso: usa «Deshacer»."*. Borrar I es lo mismo que "Deshacer" (se van J y R). |
| Borrar la deuda | Como en §6: se van A y R; K, I y J se quedan en sus meses, sin enlace. |
| Borrar el mes de G | Se van G, K, A y R; I y J se quedan (suman 0). Borrar el mes del pago se lleva I, J y R. |

**Aviso en §11:** al enlazar un **ingreso** a un abono de alguien que tiene partes sin devolver ("Lo pagué por otra persona"), el bloque avisa: *"Si es la devolución de su parte de un gasto, usa «Me lo ha pagado» en ese gasto: así no cuenta dos veces."*.

**Datos** (migración **`0019_me_lo_ha_pagado.sql`**):
- `debt_payments.repays_payment_id uuid` → FK `debt_payments(id)` **`on delete cascade`** (borrar A borra R), distinto de `id` y único (una devolución por parte).
- `movements.offsets_movement_id uuid` → FK `movements(id)` **`on delete cascade`** (borrar I borra J), distinto de `id`.
- Trigger `movements_repay_delete_payment`: al borrar I (con `debt_payment_id` → un R), se borra R.
- `movements_cover_follow` (0010): K solo toma la fecha de G mientras es `interno`.
- RPC `repay_cover(p_payment, p_date, p_month, p_category, p_income_concept, p_offset_concept, p_group)` y `undo_repay_cover(p_payment)` (A o R), atómicas. La app calcula el plan y los textos (`domain/coverRepay.ts`) y la función vuelve a validar lo básico.
- Migración `0021_me_lo_ha_pagado_por_adelantado.sql`: `repay_cover` admite en el mes de G una fecha anterior a ese mes si se abrió por adelantado.
- `Repo.repayCover(paymentId, date, categoryId)` y `Repo.undoRepayCover(paymentId)`. `exportAll` incluye las columnas nuevas sin más.

### 8.9 Casos de prueba: «Me lo ha pagado» (Carlos como en B1, resto 270; "Comer fuera / basura" previsto 100)

Partida: en 202612, gasto G "Cena" 100 `cobrado` del 05/12, con Carlos 50: K −50 `interno`, A −50 `pagado`; `spent` 50; Carlos resto 320.

| # | Datos | Resultado |
|---|---|---|
| R1 | «Me lo ha pagado» el 21/12 | K −50 **`cobrado`** del 21/12 (con `cleared_at`); R +50 `pagado` 202612 "Cena"; Carlos resto **270**; `spent` sigue en 50 y el resumen del mes no cambia |
| R2 | Sin esta función: ingreso −50 `cobrado` enlazado a un abono de Carlos | `spent` 0: el mes tiene 50 € de más (el fallo que corrige R1) |
| R3 | Tras R1, "Deshacer" | K −50 `interno` del 05/12; R borrado; Carlos resto 320 |
| R4 | Tras R1: borrar G, quitar a Carlos, su parte a 30 o borrar A | No se guarda: "Carlos ya te pagó su parte: deshaz antes «Me lo ha pagado»." |
| R5 | Tras R1, G pasa al 10/12 y luego a "Javi otros" | K sigue el 21/12 y se va a "Javi otros" |
| R6 | 202612 **cerrado**, 202701 abierto. «Me lo ha pagado» el 05/01/2027 | 202612 no cambia (K `interno`). En 202701, "Comer fuera / basura": I −50 `cobrado` "Carlos (devuelve su parte)" y J +50 `interno` "Ya contado en diciembre 2026", del 05/01, grupo "Cena · Carlos te lo pagó" que suma 0; `spent` de la categoría y resumen de 202701 sin cambios. R +50 `pagado` 202701. Carlos resto 270 |
| R7 | Tras R6, "Deshacer" | Se borran I, J y R; Carlos resto 320. Con 202701 cerrado: "enero 2027 está cerrado." |
| R8 | Tras R6: borrar J; cambiar el importe de I; borrar I | No / no se guarda / se van I, J y R (Carlos 320) |
| R9 | Fecha 30/11; fecha en 202702 sin abrir; fecha en 202612 con 202612 cerrado | "No puede ser antes de diciembre 2026, el mes del gasto." / "Abre antes febrero 2027." / "diciembre 2026 está cerrado." |
| R10 | Como R6, pero G en una categoría solo de 202612 («Viaje») | No se guarda sin elegir otra: "Elige una categoría." |
| R11 | G 90 con Carlos 30 y Ana 20; «Me lo ha pagado» de Carlos | Solo la K de Carlos pasa a `cobrado`; Ana sigue `interno`. Quitar a Ana sí se puede; cambiar la parte de Carlos, no |
| R12 | Tras R1, R otra vez | "Carlos ya te pagó su parte." |
| R13 | Hoy 24/12/2026, G en 202701 con fecha 24/12. «Me lo ha pagado» el 24/12; el 30/11 | K −50 `cobrado` del 24/12, en 202701; R +50 `pagado` 202701; diciembre no cambia / "No puede ser antes de diciembre 2026." |

## 9. Deuda pagada con una hucha

Una deuda `debo` (p. ej. el préstamo de César, 250 €) se va pagando con una **hucha**: un recurrente con N cuotas que aparta dinero cada mes. Cada cuota de la hucha cuenta como un abono de la deuda, sin apuntar nada dos veces.

### 9.1 Enlazar

- Solo deudas **`debo`**. La hucha tiene que ser un recurrente **activo** con `installments`, **no aplazado** (`deferred` es lo contrario: ya está pagado). Una hucha paga como mucho **una** deuda, y una deuda se paga como mucho con una hucha.
- Se enlaza desde el detalle de la deuda (**"Pagar con una hucha"**) o al crearla (en "Nueva deuda" con "Debo", como alternativa a "Planificar cuotas"). El formulario pide la **hucha** y **"Primera cuota que cuenta"** (un mes; por defecto, el mes natural actual).
- Al confirmar, en una sola operación atómica:
  1. `debts.recurring_id` = la hucha y `debts.category_id` = null (el campo de categoría se desactiva mientras esté enlazada: los abonos ya entran en el Mes como cuotas de la hucha y no hacen falta movimientos "(abono)").
  2. Los abonos **`pendiente`** de la deuda se **sustituyen** (se borran, junto con sus previstos enlazados). Los `pagado` y `perdonado` se quedan.
  3. Se calcula `resto` (§3) con lo que queda y se crean abonos mes a mes desde la primera cuota que cuenta, **uno por mes** con el **importe de la cuota**, hasta que su suma llegue o pase de `resto` (`ceil(resto / cuota)` abonos). No se recorta el último: si la suma no coincide con `resto`, sale el aviso de §3 ("Sobran X € planificados").
  4. Para cada uno de esos meses que ya esté **abierto** y tenga el movimiento de la hucha: el movimiento se enlaza (`debt_payment_id`) a su abono. Si el movimiento está `cobrado` o `interno`, el abono nace `pagado` con su importe; si está `previsto`, nace `pendiente` con su importe. Si el mes está abierto pero no tiene la cuota, el abono queda `pendiente` sin movimiento (saldrá como atrasado cuando pase el mes).
  5. Las cuotas de meses **anteriores** a la primera que cuenta no se tocan.
- Antes de confirmar se ve la vista previa: abonos que se borran, abonos nuevos (mes, importe, estado) y el aviso de §3 si lo hay.

### 9.2 Al abrir un mes

En `planNewMonth`, para cada hucha enlazada a una deuda **no cerrada** con algún abono `pendiente` en ese `ym` (si hay varios, el más antiguo por `created_at`):
- El movimiento de la cuota se crea como siempre (concepto "Préstamo César (3/10)", categoría e importe de la hucha, estado "Nace como") y además lleva `debt_payment_id` de ese abono.
- El abono toma el **importe de la cuota**. Si la cuota nace `cobrado` o `interno`, el abono pasa a **`pagado`** en la misma transacción (la nueva versión de `open_month` en la 0012, con la misma firma). Al abrir no sale el diálogo de replanificar: si hay diferencias, se ven en el aviso de §3.
- Para las deudas con hucha **no** se crea el movimiento aparte "<nombre> (abono)" de §5.
- En la vista previa de "Abrir mes", esa cuota lleva un 🔗 con el nombre de la deuda.

### 9.3 Durante el mes

Las cuotas enlazadas siguen las reglas de sincronización de §5 sin cambios: "Cobrado" en Banco, "Pagar" de una superhucha, editar el importe del previsto, Replanificar si se paga de menos, etc. Lo mismo al marcar "Pagado" en Atrasos un abono con su cuota prevista enlazada.

### 9.4 Atrasos y Ajustes

- **Detalle de la deuda:** línea *"Se paga con la hucha «Préstamo César» · 25,00 €/mes"* y botón **"Dejar de pagar con la hucha"**. En los abonos no sale "Añadir al mes". "+ Abono" sigue funcionando para apuntar a mano un pago extra (sin movimiento en el Mes).
- **"Dejar de pagar con la hucha"** (con confirmación): `recurring_id` = null. Los abonos se quedan como están, pero los movimientos `previsto` pierden el enlace (`debt_payment_id` = null). Los cobrados e internos conservan el suyo. Después se puede volver a poner la categoría.
- **Resto ≤ 0 con la hucha aún activa:** el detalle muestra *"La deuda ya está pagada. ¿Desactivar la hucha?"* con el botón **"Desactivar la hucha"** (pone `recurring.active = false`). Al **"Cerrar"** una deuda con hucha activa se ofrece lo mismo.
- **Ajustes › Recurrentes:** en una hucha enlazada se ve *"Paga la deuda «César»"* (solo lectura). La casilla "Pago aplazado" se desactiva mientras esté enlazada. Al **borrar** la hucha, la confirmación avisa de que la deuda deja de pagarse con ella (`recurring_id` → null por la FK).
- Borrar la deuda no toca la hucha: sus cuotas siguen saliendo, ya sin enlace.

### 9.5 Datos y dominio

- `debts.recurring_id uuid` → FK `recurring(id)` **`on delete set null`**, con un índice único parcial `(user_id, recurring_id) where recurring_id is not null`.
- `open_month`: `create or replace` con la misma firma; inserta igual que ahora y además pasa a `pagado` (con `|amount|`) los abonos enlazados a movimientos que nacen `cobrado` o `interno`, y pone el importe de la cuota en los que nacen `previsto`.
- Enlazar se calcula en el dominio (`planJarLink(debt, pagos, hucha, movimientos de la hucha por mes, primeraYm)` → abonos que se borran, abonos nuevos con su id y enlaces de movimientos) y se aplica de forma atómica (en Supabase, la función RPC `link_debt_jar` de la 0012; los ids de los abonos nuevos se generan en el cliente). Un mes "abierto" aquí es cualquier mes que exista, cerrado o no. Si la cuota de un mes ya paga un abono que se queda (por ejemplo, tras quitar y volver a poner la hucha), ese mes se salta. Solo se borran los previstos "(abono)" de los pendientes sustituidos, nunca una cuota de la hucha. Al editar en Atrasos un abono enlazado a una cuota, la cuota conserva su concepto y, si el abono cambia de mes, solo pierde el enlace.
- Validación en el dominio con estos errores: *"Solo se puede pagar con una hucha lo que debes."*, *"Esa hucha ya paga la deuda «X»."*, *"Elige una hucha activa con cuotas."*.

### 9.6 Casos de prueba (`ym = 202612`; César `debo` 250 sin abonos salvo que se diga)

| # | Datos | Resultado |
|---|---|---|
| G1 | Hucha "Préstamo César" 25 × 10 desde 202701 (nace previsto). Se enlaza con primera cuota 202701 | 10 abonos `pendiente` de 25 (202701 a 202710); planificado 250 = resto; sin aviso; `category_id` null |
| G2 | Tras G1, se abre 202701 | Un movimiento "Préstamo César (1/10)" `previsto` +25 con el `debt_payment_id` del abono de 202701. No se crea "César (abono)" |
| G3 | Tras G2, ese previsto pasa a cobrado | Abono 202701 `pagado` 25; resto 225 |
| G4 | Tras G2, pasa a cobrado por 20 | Abono `pagado` 20 y se ofrece replanificar los 5 que faltan (como E2) |
| G5 | Hucha 25 × 10 desde 202610, con 202610 y 202611 `cobrado` y 202612 `previsto` (meses abiertos). Se enlaza con primera cuota 202611 | 10 abonos: 202611 `pagado` 25 (enlazado), 202612 `pendiente` 25 (enlazado al previsto) y de 202701 a 202708 `pendiente` 25. 202610 no cuenta. Resto 225, planificado 225 |
| G6 | Hucha 30 × 10 desde 202701, primera cuota 202701 | `ceil(250 / 30)` = 9 abonos de 30 = 270; aviso "Sobran 20 € planificados" |
| G7 | Como G1, pero la hucha nace `interno`; se abre 202701 | Cuota `interno` +25 enlazada y abono 202701 `pagado` 25 en la misma operación; resto 225 |
| G8 | César con 50 `pagado` (202611) y pendientes 100 (202701) y 100 (202702). Se enlaza G1 | Se borran los 2 pendientes; resto 200 → 8 abonos de 25 (202701 a 202708); el pagado de 50 se queda |
| G9 | Tras G1, la cuota de 202703 (previsto) se cambia a 15 en el Mes | Abono 202703 `pendiente` 15; aviso "Faltan 10 € por planificar" |
| G10 | Deuda `me_deben`; hucha aplazada; hucha ya enlazada a otra deuda | No se puede enlazar; errores de §9.5 |
| G11 | Tras G1, "Dejar de pagar con la hucha" con 202701 ya abierto (previsto enlazado) | `recurring_id` null; el previsto de 202701 pierde el enlace; los 10 abonos se quedan `pendiente`. Al abrir 202702 la cuota sale sin enlace |
| G12 | Tras pagar las 10 cuotas de G1 (resto 0) | Aviso "La deuda ya está pagada. ¿Desactivar la hucha?"; al aceptar, la hucha queda `active = false` |

## 10. Fuera de alcance (fase 13)

- Que otra persona pague algo mío (aumentar una deuda `debo` desde el Mes): se apunta a mano como abono negativo, como hasta ahora.
- Repartir un mismo gasto entre varias personas: un gasto se enlaza a una sola deuda. Para dos personas se parte el gasto en dos movimientos.
- Saldo acumulado de las huchas: es la fase 14.

---

# Ampliación (fase 13b): enlazar un pago ya hecho

## 11. Enlazar un pago ya hecho

A veces el pago de un atraso no pasa por su previsto "(abono)": por ejemplo, hago a César una transferencia de 50 € y la apunto en el Mes como un gasto normal, ya `cobrado`. Hasta ahora había que marcar además el abono como pagado en Atrasos, apuntando lo mismo dos veces. Lo mismo pasa con una aportación a una hucha fuera de su cuota.

### 11.1 Qué se puede enlazar

En el formulario de movimiento del Mes, bloque **"Es un pago de Atrasos o de una hucha"** (casilla). Sale si:
- el movimiento está **`cobrado` o `interno`** (un previsto ya tiene su propio camino: "Añadir al mes"),
- no es una cuota de hucha (recurrente con `installments`), ni una compensación, ni un gasto con "Lo pagué por otra persona" (los dos bloques se excluyen: al marcar uno, el otro se oculta),
- no tiene ya un abono enlazado de otra forma (si tiene uno, el bloque sale marcado: ver §11.3),
- y el mes no está cerrado.

Al marcarla aparece **"Qué paga"**, un desplegable con:
- **Abonos** pendientes **sin movimiento** (en ningún mes) de las deudas **abiertas**, agrupados por deuda: *"diciembre 2026 · 50,00 €"*, con *"· atrasado"* si su mes ya pasó. Un **gasto** solo ve las deudas **`debo`**; un **ingreso**, solo las **`me_deben`** (Carlos me paga). Los abonos con previsto "(abono)" no salen: ese previsto ya es su pago.
- **Huchas** (solo para gastos): los recurrentes **activos** con `installments` y **no aplazados**, como **aportación extra**.

Si no hay nada que enlazar, la casilla sale desactivada con el texto *"No hay abonos pendientes ni huchas para enlazar."*

### 11.2 Qué hace

**Abono:** el movimiento toma `debt_payment_id` = el abono y se aplica la sincronización de §5, sin nada nuevo:
- Importe igual que el abono → el abono pasa a **`pagado`**.
- **Menor** → el abono sigue pendiente y se ofrece **Replanificar** con `pagadoReal` = el importe (como E2).
- **Mayor** → el abono pasa a `pagado` con el importe y el exceso se descuenta de los pendientes posteriores (§3).
- El abono **no cambia de mes**: un atrasado de noviembre pagado en diciembre se queda en noviembre, ya pagado.

Debajo del desplegable se ve qué va a pasar: *"El abono pasará a pagado (50,00 €)."*, *"Faltan 20,00 €: después podrás replanificarlos."* o *"Sobran 20,00 €: se descuentan de los abonos siguientes."*

**Hucha (aportación extra):** el movimiento toma `extra_jar_id` = la hucha. Es solo un enlace: la cuota prevista de ese mes **no cambia**, ni su número (3/10), ni los cálculos del Mes (el gasto cuenta en su categoría como cualquier otro). El saldo de la hucha (fase 14, spec 01 §7) suma también estas aportaciones mientras estén `cobrado` o `interno`; al quitar el enlace dejan de contar.

### 11.3 Después de enlazar

| Acción | Resultado |
|---|---|
| Abrir un movimiento enlazado | El bloque sale marcado con lo que paga (aunque el abono ya esté pagado y no salga en la lista). |
| Cambiar "Qué paga" a otro abono | El nuevo se sincroniza como en §11.2 y el anterior vuelve a **`pendiente`** con su importe actual. |
| Desmarcar la casilla (**"Quitar enlace"**) | Abono: el movimiento pierde el enlace y el abono vuelve a **`pendiente`** con su importe actual (si se había replanificado, lo replanificado se queda). Hucha: solo se quita `extra_jar_id`. El movimiento no cambia. |
| Cambiar el importe o el estado de un movimiento enlazado a un abono ya pagado | Nada cambia en el abono (como hasta ahora). |
| Borrar el movimiento | Abono: se queda como esté (como hasta ahora). Hucha: nada. |
| Borrar la hucha (Ajustes) | `extra_jar_id` → null por la FK. El gasto se queda. |
| En el Mes | El movimiento lleva un 🔗 (*"Pago de Atrasos"* o *"Aportación a una hucha"*). |

Errores: casilla marcada sin elegir → *"Elige qué paga."*; enlace nuevo con el movimiento `previsto` → *"Solo se puede enlazar un pago cobrado o interno."*; signo que no cuadra (un ingreso con un abono de lo que debes, o con una hucha) → *"Un gasto solo puede pagar lo que debes o una hucha; un ingreso, lo que te deben."*.

### 11.4 Datos y dominio

- Migración **`0014_aportacion_extra_hucha.sql`**: `movements.extra_jar_id uuid` → FK `recurring(id)` **`on delete set null`**. `open_month` y `set_movement_cover` no cambian (la columna nace null). `exportAll` la incluye sin más.
- Enlazar con un abono no cambia el esquema: es `saveMovement` con `debt_payment_id`.
- Dominio puro en `src/domain/paymentLink.ts`, con tests: qué movimientos pueden enlazarse, opciones del desplegable, validación, texto de lo que va a pasar y el enlace guardado de un movimiento.
- `data/linkActions.ts` guarda el movimiento con el enlace (encima de `saveMovementWithCover`) y devuelve a `pendiente` el abono que se suelta.

### 11.5 Casos de prueba (`ym = 202612`)

César `debo` 250 sin hucha, con abonos `pendiente` de 50 en 202611 (atrasado) y 50 en 202612, ninguno con movimiento. Carlos como en B1.

| # | Datos | Resultado |
|---|---|---|
| H1 | Gasto "Transferencia César" 50 `cobrado` en 202612, enlazado al abono de 202611 | Abono 202611 `pagado` 50 (sigue en 202611); `atrasado` 0; resto 200 |
| H2 | Como H1, pero el gasto es 30 | El abono sigue pendiente y se ofrece Replanificar con 30 (faltan 20) |
| H3 | Como H1, pero el gasto es 70 | Abono 202611 `pagado` 70; el de 202612 baja a 30; resto 180 |
| H4 | Ingreso −40 `cobrado` y Carlos con un pendiente de 40 sin movimiento | Abono `pagado` 40. Un gasto no ve a Carlos en la lista, y un ingreso no ve a César ni las huchas |
| H5 | El abono de 202612 tiene su previsto "César (abono)" | No sale en la lista |
| H6 | Tras H1, "Quitar enlace" | El gasto se queda sin enlace; abono 202611 `pendiente` 50; resto 250 |
| H7 | Gasto 30 `cobrado` "Extra viaje" enlazado a la hucha "Viaje" | `extra_jar_id` = Viaje; la cuota de "Viaje" del mes no cambia; la categoría suma 30 como cualquier gasto |
| H8 | Gasto `previsto` con la casilla marcada | No se guarda: "Solo se puede enlazar un pago cobrado o interno." |
| H9 | Tras H7, se borra la hucha "Viaje" | El gasto se queda, con `extra_jar_id` null |
| H10 | Cuota de una hucha, compensación "(su parte)" o gasto con "Lo pagué por otra persona" | El bloque no sale |
