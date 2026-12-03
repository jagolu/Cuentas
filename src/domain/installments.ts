// Huchas y anualidades: contador cíclico "(k/N)". Portado de docs/reference/logic.js.
import { ymToIndex } from './month';
import type { Recurring } from './types';

/** Número de cuota k (1..N) en `ym` para una hucha de N cuotas que empieza en `startYm`. Cicla también hacia atrás. */
export function installmentNumber(
  ym: number,
  startYm: number | null,
  n: number | null,
): number | null {
  if (!n || !startYm) return null;
  const d = ymToIndex(ym) - ymToIndex(startYm);
  return (((d % n) + n) % n) + 1;
}

/** Concepto del previsto: "Furbo (4/12)" si es hucha; si no, el concepto tal cual. */
export function recurringConcept(
  rec: Pick<Recurring, 'concept' | 'installments' | 'start_ym'>,
  ym: number,
): string {
  const k = installmentNumber(ym, rec.start_ym, rec.installments);
  return k ? `${rec.concept} (${k}/${rec.installments})` : rec.concept;
}
