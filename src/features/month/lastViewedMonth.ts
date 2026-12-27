// Último mes visto en la pestaña Mes. Solo en memoria: al recargar o volver a abrir la app se
// empieza otra vez por el mes por defecto (spec 03).
let lastViewed: number | null = null;

export const readLastViewedMonth = (): number | null => lastViewed;

export function rememberLastViewedMonth(ym: number): void {
  lastViewed = ym;
}
