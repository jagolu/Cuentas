# 01 · Reglas de dominio (cálculos)

> Implementación de referencia validada: `docs/reference/logic.js`. Tests: `docs/reference/logic.test.mjs`.
> Esta spec explica el **porqué**; la referencia es el **cómo**. Si discrepan, manda la referencia (está probada contra el Excel real).

## 1. Conceptos

- **Mes** (`ym` = 202612): tiene `base_income` (lo que entra, 2.393 €), `savings` (ahorro objetivo del mes), `carry_over` (resto del mes anterior) y `closed`.
- **Categoría:** grupo `fijo` u `opcional`, con `budget` (presupuesto mensual "libre"), `pool` opcional (bolsa compartida) y `external` (se paga desde otra cuenta, p. ej. Caja Rural).
- **Categoría del mes:** una categoría con `month_id` existe solo en ese mes (p. ej. «Viaje», 150 €, con varios gastos). Calcula igual que cualquier otra; su `original` y su `prevision` arrancan en su presupuesto. No se copia al abrir meses nuevos, no sale en Ajustes y se borra con su mes.
- **Recurrente:** un gasto que se repite cada mes (Netflix, Común…). Al abrir un mes se crea como movimiento **previsto**. Puede ser una **hucha o anualidad** con `installments` = N y `start_ym`: su concepto lleva el contador "(k/N)".
- **Movimiento:** importe (positivo = gasto, negativo = ingreso o devolución), concepto, fecha, categoría y estado:
  - `previsto`: todavía no se ha cobrado, pero **cuenta como gastado** (el naranja del Excel);
  - `cobrado`: ya está en el banco (el verde);
  - `interno`: no pasa por el banco (ajustes, huchas internas; el azul). En los cálculos es igual que `cobrado`.
- **Hucha y superhucha:** un recurrente con cuotas es una hucha (lila). Su `jar_group` (alias) agrupa varias huchas en una sola línea en las pantallas Mes y Banco, y es **un único pago**: desde esa línea (la raíz) se pagan todas sus huchas previstas a la vez, sin cambiar los importes (p. ej. Gaticos = 4,50 + 4,50 + 6 + 36 = 51 €, una transferencia). Es la **única** forma de pagarlas: una hucha de una superhucha no pasa a cobrado ni a interno por separado (`selectableStatuses`), y en «Validar pagos» la superhucha también sale como un solo pago. `initial_status` dice con qué estado nace su movimiento al abrir un mes.
- **Presupuesto del mes por categoría** (`month_budgets`):
  - `original`: lo esperado al abrir el mes = `max(category.budget, suma de sus recurrentes)`. Se usa para el "Expected" y para calcular el EXTRA. No se edita en la pantalla Mes: solo cambia al modificar el presupuesto de la categoría en Ajustes, y entonces se recalcula (junto con `prevision`) en el mes actual y los siguientes abiertos y no cerrados.
  - `prevision`: presupuesto libre ajustable durante el mes. Arranca igual que `category.budget`. Ejemplo: en noviembre puse Jueguitos a 0 porque ya no iba a gastar más.

## 2. Cálculo por categoría

```
spent     = suma de importes de sus movimientos (previstos + cobrados)
remaining = presupuesto aún no gastado (la línea "(PREV)" del Excel)
total     = spent + remaining           ← lo que cuenta en el resumen
extra     = cuánto me he pasado sobre `original`
```

### 2.1 Categorías sin bolsa
- Si la categoría **tiene presupuesto** (`budget > 0` o `prevision > 0`): `remaining = max(0, prevision − spent)`.
- Si **no tiene** (Común, Mensualidades, Ajustes…): `remaining = 0`. Su total es la suma de lo apuntado, **aunque sea negativo**.
- `extra = max(0, spent − original)`.

### 2.2 Bolsas compartidas (`pool`)
Varias categorías comparten un presupuesto conjunto. En el Excel son las fórmulas `IFS` de B51/F51 (Jueguitos + Javi otros) y F70/J70 (Necesarios + Inútiles). Necesarios es *fijo* e Inútiles es *opcional*: una bolsa puede mezclar grupos.

```
P = Σ prevision, S = Σ spent (de los miembros)
si S ≤ P:
   exceso = Σ max(0, spent_i − prevision_i)        (lo que se pasan las que se pasan)
   para cada miembro, en orden de `sort`:
      si se pasa → remaining = 0, covered = spent − prevision
      si no      → remaining = (prevision − spent) − lo que absorba del exceso (hasta agotar el exceso)
si S > P: remaining = 0 en todos
extra de la bolsa = max(0, S − Σ original), repartido entre los miembros que superan su original
```
Con 2 miembros coincide **exactamente** con las fórmulas IFS del Excel (test aleatorio de 5.000 casos en la referencia).

## 3. Resumen del mes

```
expected.fijos      = Σ original (grupo fijo)
expected.opcionales = Σ original (grupo opcional)
expected.ahorro     = savings
expected.resto      = base − expected.fijos − expected.opcionales − savings

real.fijos          = Σ total (grupo fijo)
real.opcionales     = Σ total (grupo opcional)
real.ahorro         = savings
real.resto          = base + carry_over − real.fijos − real.opcionales − savings

pct.x               = real.x × 100 / base     (se muestra con 2 decimales)
toMainAccount       = base − Σ total de categorías `external`   ("Caixa" = 2.393 − 858 = 1.535)
pendingTotal        = Σ importes de movimientos previstos
budgetLeft          = Σ remaining
available           = base + carry_over − savings − Σ importes de movimientos cobrados o internos
                    = real.resto + pendingTotal + budgetLeft
unassigned          = available − pendingTotal
                    = real.resto + budgetLeft
```
**Disponible sin previstos** (`available`, no está en el Excel): lo que puedo gastar de verdad este mes si no se cobra ningún previsto, ni gasto ni ingreso. El ahorro ya está descontado y el presupuesto sin gastar sí está dentro.

**Disponible sin presupuestar** (`unassigned`): lo anterior menos los previstos sin cobrar, es decir, lo que no está comprometido en ningún pago apuntado. Ejemplo de enero de 2027: 202,16 − 122,01 = 80,15. Incluye lo que queda por gastar en los presupuestos de las categorías (`budgetLeft`, que ya no sale en la pantalla Mes, solo en el PDF).

**Colores del resumen:** fijos y opcionales en verde si real ≤ esperado y en rojo si no. Resto en verde si ≥ 0 y en rojo si < 0. Ahorro: verde si se cumple el objetivo. En el Excel este aviso estaba roto porque apuntaba a V14, una celda vacía.

> En el Excel el arrastre se metía dentro de Fijos (casilla B70 en la columna Ajustes). En la app va aparte (`carry_over`), así que `real.fijos(app) = real.fijos(Excel) + carry_over`. El resto final es idéntico.

## 4. Abrir un mes
`planNewMonth({ ym, settings, categories, recurring, previousResto })`:
1. `month`: `base_income` y `savings` salen de settings, y `carry_over = previousResto`. Este es el `real.resto` del mes existente más reciente anterior a `ym`, o 0 si no hay ninguno.
2. `month_budgets`: uno por cada categoría activa, con `original = max(budget, Σ recurrentes)` y `prevision = budget`.
3. `movements`: uno **previsto** por cada recurrente activo, con fecha del día 1 y concepto con contador si es hucha.

El arrastre queda fijado al abrir el mes. Si después se cambia el mes anterior, la app avisa ("el mes anterior ahora termina en X") y ofrece recalcularlo.

## 5. Contador de huchas o anualidades
`k = ((meses entre start_ym y ym) mod N) + 1`. Es cíclico: después de 12/12 vuelve a 1/12. Funciona también para meses anteriores a `start_ym`.

## 6. Formato e introducción de importes
- Se muestra con `Intl.NumberFormat('es-ES')` y 2 decimales + " €".
- Se aceptan `12,5`, `1.234,56`, `-8.01` y `20 €`. Un texto vacío no es un importe válido.
- En el formulario hay un interruptor **Gasto/Ingreso**, porque el teclado decimal del iPhone no tiene signo menos. El signo se guarda en el importe.

## 7. Saldo de las huchas
Lo que llevo ahorrado en cada hucha. Sustituye la cuenta que hacía a mano con el contador "(k/N)" del Excel. Las retiradas (sacar dinero de la hucha) quedan para más adelante (fase opcional): hasta entonces el saldo solo crece dentro de cada vuelta del contador y vuelve a cero al empezar la siguiente.

- **Qué hucha tiene saldo:** un recurrente con `installments` (activo o no) que **no** es un pago aplazado (`deferred`: ya está pagado, es lo contrario de ahorrar) y que **no** paga una deuda (ninguna deuda tiene `recurring_id` = esa hucha; su resto ya se ve en Atrasos, spec 07 §9). Para las demás, el saldo es `null` y no se muestra.
- **Saldo** = `recurring.initial_balance` (si es de la vuelta actual) + Σ `amount` de las **aportaciones** de la vuelta actual, con `r2()` en cada suma. Una aportación es un movimiento con estado `cobrado` o `interno` y `debt_payment_id` nulo, de cualquier mes (abierto o cerrado), que es una **cuota** de la hucha (`recurring_id` = la hucha) o una **aportación extra** enlazada a ella (`extra_jar_id` = la hucha, spec 07 §11). Los `previsto` no cuentan hasta que se pagan (por ejemplo con "Pagar" de la superhucha o "Cobrado" en Banco).
  - Cuenta el importe **del movimiento**, no el del recurrente: si se edita una cuota, cuenta lo editado.
  - Una cuota enlazada a un abono (`debt_payment_id`) nunca cuenta, aunque la hucha se desenlace después: ese dinero pagó la deuda.
- **Vueltas:** el saldo **vuelve a cero** al empezar cada vuelta del contador: en el mes de la cuota 1/12 solo cuenta lo aportado desde ese mes (0 mientras la cuota siga `previsto`). Lo de la vuelta anterior, **también el saldo inicial**, ya no cuenta; al ver un mes de la vuelta anterior, se ve su saldo de entonces.
  - El saldo inicial es de la vuelta del mes anterior a la primera cuota apuntada en la app (en cualquier estado). Si esa primera cuota es la de `start_ym`, es de la primera vuelta. Sin cuotas apuntadas, cuenta siempre.
  - Si ninguna cuota es anterior a `start_ym`, lo aportado antes (aportaciones extra) es de la primera vuelta.
  - Una hucha **inactiva** no empieza vueltas nuevas: se queda en la de su última aportación.
- **Saldo inicial** (`recurring.initial_balance`, migración 0013): lo que ya llevaba ahorrado antes de apuntar sus cuotas en la app (los meses del Excel). Importe ≥ 0, por defecto 0. Cambiarlo afecta al saldo al momento (no espera a los meses que se abran) mientras su vuelta sea la actual. En una hucha aplazada no se usa.
- **Meses con los datos borrados** (spec 08): lo aportado por los movimientos borrados se guarda en `months.snapshot` y sigue contando en su mes.
- **Hasta un mes:** el saldo "hasta `ym`" (pantalla Mes) cuenta las aportaciones de la vuelta de `ym` en meses ≤ `ym`. En Ajustes cuenta toda la vuelta del mes natural actual, también las cuotas ya pagadas por adelantado.
- **Saldo de una superhucha** en un mes = Σ saldos hasta ese mes de las huchas que forman su línea en ese mes (las que tienen cuota en ese mes y categoría), saltándose las que tienen saldo `null`. Si todas lo tienen `null`, la superhucha tampoco tiene saldo.
- Funciones en `src/domain/jarBalance.ts`: `jarBalance(recurring, movements, debts, ym, scope?)` → `number | null` (`scope`: `'hasta'`, por defecto, o `'vuelta'`), `jarBalances(...)` → mapa id → saldo de las que lo tienen, `jarInitialCounts(recurring, movements, ym)`, `jarGroupBalance(recurrings, movements, debts, uptoYm)` y `sumJarBalances(ids, saldos)` → `number | null`, donde `movements` son los movimientos de huchas de todos los meses con el `ym` de su mes (`Repo.listJarMovements`). Casos F de la spec 06.
