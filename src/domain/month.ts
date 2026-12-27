// Helpers de meses como entero YYYYMM (p. ej. 202612). Portado de docs/reference/logic.js.

/** Índice absoluto de mes (año × 12 + mes − 1), para sumar y restar meses. */
export const ymToIndex = (ym: number): number => Math.floor(ym / 100) * 12 + ((ym % 100) - 1);
export const indexToYm = (i: number): number => Math.floor(i / 12) * 100 + (i % 12) + 1;

/** Suma (o resta, con n negativo) meses a un YYYYMM. */
export const ymAdd = (ym: number, n: number): number => indexToYm(ymToIndex(ym) + n);

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const;

/** "diciembre 2026" */
export const ymLabel = (ym: number): string =>
  `${MESES[(ym % 100) - 1] ?? '?'} ${Math.floor(ym / 100)}`;

/** Mes (YYYYMM) de una fecha, en hora local. Por defecto, el mes actual. */
export const ymFromDate = (d: Date = new Date()): number =>
  d.getFullYear() * 100 + d.getMonth() + 1;

/** Lee un YYYYMM de la URL ("202612" → 202612). Devuelve null si no es un mes válido. */
export function parseYm(s: string | undefined): number | null {
  if (!s || !/^\d{6}$/.test(s)) return null;
  const ym = Number(s);
  const m = ym % 100;
  return m >= 1 && m <= 12 ? ym : null;
}

/** Día 1 del mes en formato ISO: "2026-12-01". */
export const ymFirstDay = (ym: number): string =>
  `${Math.floor(ym / 100)}-${String(ym % 100).padStart(2, '0')}-01`;

/** Mes (YYYYMM) de una fecha ISO: "2026-12-24" → 202612. */
export const ymOfDate = (iso: string): number =>
  Number(iso.slice(0, 4)) * 100 + Number(iso.slice(5, 7));

/**
 * Mes que muestra por defecto la pestaña Mes: el más tardío que siga abierto (sin cerrar), aunque
 * sea futuro. Si no hay ninguno, el actual.
 */
export function defaultYm(months: { ym: number; closed: boolean }[], current: number): number {
  const open = months.filter((m) => !m.closed).map((m) => m.ym);
  return open.length > 0 ? Math.max(...open) : current;
}
