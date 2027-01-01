# 06 · Casos de prueba (números reales del Excel)

Todos están automatizados en `docs/reference/logic.test.mjs` y deben portarse a `src/domain/*.test.ts`.

## A. Plantilla "Default" sin movimientos extra (datos de `seed.js`)
| Concepto | Valor esperado | Celda Excel |
|---|---|---|
| Expected fijos | 1.428,61 | U101 / V9 |
| Expected opcionales | 447,50 | U100 / V11 |
| Real fijos | 1.428,61 | V19 |
| Real opcionales | 447,50 | V21 |
| Resto (ahorro 500) | 16,89 | V25 |
| A cuenta principal | 1.535,00 | H8 |
| % ahorro | 20,89 % | P5 |
| Gato: remaining | 5,76 | R70 |

## B. Contadores en diciembre 2026
Hucha vacuna Quasi (12/12) · Hucha vacuna Termi (3/12) · Hucha pipeta trimestral (2/3) · Hucha pienso (1/2) · Amazon (12/12) · Furbo (4/12) · Crunchyroll (7/12).
En enero 2027: Quasi (1/12), Pienso (2/2).

## C. Bolsas compartidas
5.000 casos aleatorios comparados con la transcripción literal de las fórmulas IFS (B51/F51). Ejemplos a mano:
| prev A | prev B | gasto A | gasto B | remaining A | remaining B |
|---|---|---|---|---|---|
| 100 | 30 | 50 | 10 | 50 | 20 |
| 100 | 30 | 120 | 0 | 0 | 10 |
| 100 | 30 | 20 | 50 | 60 | 0 |
| 100 | 30 | 120 | 40 | 0 | 0 |

## D. Diciembre 2026 real (con los movimientos del fichero Gastos_202612)
Ahorro 300 y arrastre +134,38 (el resto de noviembre). Se elimina el recurrente "Ahorro por si acaso" y Común pasa a 448 (cobrado).
| Concepto | Valor |
|---|---|
| Real opcionales | 738,39 |
| Real fijos (sin arrastre, criterio Excel) | 1.412,29 |
| Resto | **−57,68** |
| EXTRA bolsa Javi | 126,88 |

## E. Importes
`'1.234,56'→1234.56`, `'12,5'→12.5`, `'-8.01'→-8.01`, `'20 €'→20`, `''→NaN`.

## F. Saldo de las huchas (spec 01 §7)
No están en la referencia: van en `src/domain/jarBalance.test.ts`.
Datos comunes. Meses abiertos en la app: 202611, 202612 y 202701.
- **Quasi:** "Hucha vacuna Quasi", 4,50 × 12 desde 202601, saldo inicial 45,00 (las 10 cuotas de enero a octubre, del Excel). Sus cuotas en la app son 202611 `cobrado` 4,50, 202612 `interno` 4,50 y 202701 `previsto` 4,50.
- **Termi:** 4,50 × 12 desde 202610, saldo inicial 0. Sus cuotas son 202611 `cobrado` 4,50 y 202612 `interno` 4,50.
- **Pipeta:** "Hucha pipeta trimestral", 6 × 3 desde 202611, saldo inicial 0. Sus cuotas son 202611 `cobrado` 6 y 202612 `previsto` 6.
- **Pienso:** 36 × 2 desde 202612, saldo inicial 0. Su cuota es 202612 `previsto` 36.
- Las cuatro están en la superhucha "Gaticos", categoría Gato.

| # | Caso | Resultado |
|---|---|---|
| F1 | Saldo de Quasi en 202612 | 45 + 4,50 + 4,50 = **54,00** (el previsto de 202701 no cuenta) |
| F2 | Quasi hasta 202611 · hasta 202610 | **49,50** · **45,00** (el saldo inicial es de esa vuelta) |
| F3 | La cuota de 202701 de Quasi (1/12, empieza otra vuelta) pasa a `cobrado` | En 202701, **4,50**: empieza de cero, sin el saldo inicial. En 202612 sigue en **54,00** |
| F4 | La cuota de 202612 de Quasi se edita a 5,00 (`interno`) | **54,50**: cuenta el importe del movimiento |
| F5 | Superhucha Gaticos en 202612 | Quasi 54,00 + Termi 9,00 + Pipeta 6,00 + Pienso 0,00 = **69,00** |
| F6 | En 202612, "Pagar" de Gaticos como Interno (Pipeta 6 y Pienso 36 pasan a `interno`) | **111,00** |
| F7 | Superhucha Gaticos en 202611 (solo tiene cuota Quasi, Termi y Pipeta) | Quasi 49,50 + Termi 4,50 + Pipeta 6,00 = **60,00** |
| F7b | Línea de la cuota de Quasi en el Mes de 202612 · de 202701 (aún `previsto`) | *"Llevas 54,00 €"* · *"Llevas 0,00 €"* (vuelta nueva, y su cuota prevista todavía no cuenta) |
| F8 | "Furbo", pago aplazado 3,20 × 12, con cuotas `cobrado` | `null`: no tiene saldo |
| F9 | Hucha "Préstamo César" 25 × 10 enlazada a una deuda `debo` | `null`. Tras "Dejar de pagar con la hucha", con 202701 `cobrado` enlazado (conserva `debt_payment_id`) y 202702 `cobrado` sin enlace: **25,00** |
| F10 | Superhucha cuya única hucha es aplazada o paga una deuda | `null`: la línea no muestra saldo. Si además tiene una hucha normal, solo suma esa |
| F11 | Netflix (sin `installments`) | `null` |
| F12 | Hucha con saldo inicial 0 y tres cuotas `interno` de 0,10 | **0,30** (con `r2`, no 0,30000000000000004) |
| F13 | Campo "Saldo inicial": `''` · `'12,5'` · `'-5'` | 0 · 12,50 · error *"El saldo inicial no puede ser negativo."* |
| F14 | Gasto "Vacuna extra" 10 `cobrado` en 202612 enlazado a Quasi como aportación extra (spec 07 §11) | Quasi **64,00**; hasta 202611 sigue en **49,50** |
| F15 | Como F14 (o `interno`): superhucha Gaticos en 202612 | 69 + 10 = **79,00** |
| F16 | Como F14, pero el gasto pasa a `previsto` (o se quita el enlace) | Quasi vuelve a **54,00** |
| F17 | Un pago de Netflix (recurrente sin cuotas) de 8,99 `cobrado` enlazado como aportación extra a Termi | Termi 9 + 8,99 = **17,99**; Quasi no cambia |
| F18 | Hucha de 4,50 × 12 desde 202601, saldo inicial 54, cuya primera cuota apuntada es la de 202701 (1/12) | `previsto`: **0,00** · `cobrado`: **4,50** |
| F19 | Hucha nueva de 6 × 3 desde 202701, saldo inicial 20, aportación extra de 30 en 202612 y cuotas `cobrado` de 202701 a 202704 | 202612: **50,00** · 202703: **68,00** · 202704: **6,00** |
| F20 | Pipeta con 202611 a 202702 `cobrado`, en Ajustes en 202612 · en 202702 | **18,00** (la 3/3 adelantada cuenta) · **6,00** |
| F21 | Quasi inactiva, en 202703 | **54,00**: no empieza otra vuelta |
