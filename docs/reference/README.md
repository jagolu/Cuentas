# Implementación de referencia (NO tocar)

JavaScript puro validado contra los ficheros reales del Excel (Default, 202611 y Gastos_202612).

- `logic.js`: todos los cálculos (categorías, bolsas compartidas, resumen, abrir mes, huchas, formato).
- `seed.js`: categorías y recurrentes sacados de la plantilla Default.
- `logic.test.mjs`: casos de la spec 06. Ejecuta `node --test docs/reference/logic.test.mjs`.

No se importa desde `src/`: se **porta** a TypeScript en `src/domain/` (fase 1 del roadmap) y sus tests se portan a Vitest.
