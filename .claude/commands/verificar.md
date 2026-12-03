---
description: Comprueba que todo está en verde y que los números siguen cuadrando con el Excel
---
1. Ejecuta `npm test`, `npm run typecheck`, `npm run lint` y `npm run build`. Informa de cualquier fallo con su causa.
2. Comprueba que los casos A–E de `docs/specs/06-casos-prueba.md` tienen un test equivalente en `src/` y que pasan. Lista los que falten.
3. Ejecuta también la referencia: `node --test docs/reference/logic.test.mjs`.
4. Revisa que ningún componente de `src/features/` o `src/components/` hace cálculos de importes por su cuenta (deben usar `src/domain/`).
5. Dame un resumen corto: OK / problemas encontrados / propuesta de arreglo. No arregles nada sin preguntarme.
