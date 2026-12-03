---
description: Hace la siguiente tarea pendiente del roadmap
---
1. Lee `CLAUDE.md` y `docs/ROADMAP.md`. Busca la **primera** casilla `[ ]` de la fase más baja que no esté terminada. $ARGUMENTS
2. Lee las specs de `docs/specs/` relacionadas con esa tarea (y `docs/reference/` si toca cálculos).
3. Antes de escribir código, cuéntame en 3–6 líneas qué vas a hacer, qué ficheros vas a tocar y cualquier duda o ambigüedad de la spec. Si hay dudas que cambien el resultado, **pregúntame y espera**.
4. Implementa solo esa tarea. Si hay lógica, escribe los tests primero.
5. Ejecuta `npm test`, `npm run typecheck` y `npm run lint` hasta que pasen.
6. Marca la casilla en `docs/ROADMAP.md`, haz un commit en español y resume en pocas líneas qué hiciste y cómo probarlo.
