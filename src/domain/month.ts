// Helpers de meses como entero YYYYMM (p. ej. 202612).
// Portado de docs/reference/logic.js. El resto de helpers (ymAdd, ymLabel…) llega en la fase 1.

/** Mes (YYYYMM) de una fecha, en hora local. Por defecto, el mes actual. */
export const ymFromDate = (d: Date = new Date()): number =>
  d.getFullYear() * 100 + d.getMonth() + 1;
