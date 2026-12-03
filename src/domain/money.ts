// Dinero: redondeo, sumas, formato y lectura de importes. Portado de docs/reference/logic.js.

/** Redondea a 2 decimales. Úsalo en cada suma. */
export const r2 = (n: number): number => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/** Suma con redondeo a 2 decimales. Los valores vacíos o no numéricos cuentan como 0. */
export function sumBy<T>(
  arr: readonly T[],
  f: (x: T) => number | null | undefined = (x) => x as number,
): number {
  return r2(arr.reduce((a, x) => a + Number(f(x) || 0), 0));
}

// useGrouping true (= "always"): es-ES por defecto no separa los miles con 4 cifras ("2393,00").
const fmt = new Intl.NumberFormat('es-ES', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: true,
});

/** Formato es-ES con 2 decimales y " €" detrás. */
export const eur = (n: number): string => `${amountText(n)} €`;

/** Como `eur`, con "+" delante de los positivos: "+134,38 €". */
export const eurSigned = (n: number): string => `${Number(n) > 0 ? '+' : ''}${eur(n)}`;

/** Porcentaje con 2 decimales: "20,89 %". */
export const pctText = (n: number): string => `${amountText(n)} %`;

/** Importe sin "€" para rellenar un campo editable: "134,38". `parseAmount` lo vuelve a leer. */
export const amountText = (n: number): string => fmt.format(Number(n) || 0);

/**
 * Lee un importe escrito a mano: "1.234,56" → 1234.56, "12,5" → 12.5, "-8.01" → -8.01, "20 €" → 20.
 * Devuelve NaN si el texto está vacío o no es un número.
 */
export function parseAmount(s: string | number | null | undefined): number {
  if (typeof s === 'number') return s;
  const t = String(s ?? '')
    .trim()
    .replace(/\s|€/g, '');
  if (!t) return NaN;
  const norm = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  return Number(norm);
}
