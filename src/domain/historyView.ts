// Histórico (spec 03): una fila por mes con resto, fijos, opcionales y ahorro, y sus colores.
import { ymLabel } from './month';
import { canPurgeMonth } from './monthPurge';
import { summaryTone } from './summaryView';
import type { Tone } from './summaryView';
import type { Month, Summary } from './types';

export interface HistoryGroupCell {
  label: 'Fijos' | 'Opcionales' | 'Ahorro';
  real: number;
  pct: number;
  tone: Tone;
}

export interface HistoryRow {
  id: string;
  ym: number;
  label: string;
  /** null si sus datos se han borrado (spec 08): no hay mes que abrir. */
  href: string | null;
  closed: boolean;
  /** Sale "Borrar datos": cerrado, terminado y sin borrar todavía. */
  canPurge: boolean;
  resto: number;
  restoTone: Tone;
  groups: HistoryGroupCell[];
}

interface Entry {
  month: Pick<Month, 'id' | 'ym' | 'closed' | 'snapshot'>;
  summary: Pick<Summary, 'expected' | 'real' | 'pct' | 'savings'>;
}

/** Filas en el mismo orden que `repo.history()` (del más reciente al más antiguo). */
export function historyRows(
  entries: readonly Entry[],
  savingsDefault: number,
  today: Date = new Date(),
): HistoryRow[] {
  return entries.map(({ month, summary: s }) => {
    const tones = month.snapshot?.tones ?? summaryTone(s, savingsDefault);
    return {
      id: month.id,
      ym: month.ym,
      label: ymLabel(month.ym),
      href: month.snapshot ? null : `/mes/${month.ym}`,
      closed: month.closed,
      canPurge: canPurgeMonth(month, today),
      resto: s.real.resto,
      restoTone: tones.resto,
      groups: [
        { label: 'Fijos', real: s.real.fijos, pct: s.pct.fijos, tone: tones.fijos },
        {
          label: 'Opcionales',
          real: s.real.opcionales,
          pct: s.pct.opcionales,
          tone: tones.opcionales,
        },
        { label: 'Ahorro', real: s.real.ahorro, pct: s.pct.ahorro, tone: tones.ahorro },
      ],
    };
  });
}
