// Histórico (spec 03): una fila por mes con resto, fijos, opcionales y ahorro, y sus colores.
import { ymLabel } from './month';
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
  ym: number;
  label: string;
  href: string;
  closed: boolean;
  resto: number;
  restoTone: Tone;
  groups: HistoryGroupCell[];
}

interface Entry {
  month: Pick<Month, 'ym' | 'closed'>;
  summary: Pick<Summary, 'expected' | 'real' | 'pct' | 'savings'>;
}

/** Filas en el mismo orden que `repo.history()` (del más reciente al más antiguo). */
export function historyRows(entries: readonly Entry[], savingsDefault: number): HistoryRow[] {
  return entries.map(({ month, summary: s }) => {
    const tones = summaryTone(s, savingsDefault);
    return {
      ym: month.ym,
      label: ymLabel(month.ym),
      href: `/mes/${month.ym}`,
      closed: month.closed,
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
