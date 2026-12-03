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
