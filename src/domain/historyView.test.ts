import { describe, expect, it } from 'vitest';
import { historyRows } from './historyView';
import type { Month, Summary } from './types';

const month = (ym: number, closed = false): Month => ({
  id: `m${ym}`,
  ym,
  base_income: 2393,
  savings: 500,
  carry_over: 0,
  closed,
  first_movement_id: null,
});

type HistSummary = Pick<Summary, 'expected' | 'real' | 'pct' | 'savings'>;

const summary = (over: Partial<HistSummary> = {}): HistSummary => ({
  savings: 500,
  expected: { fijos: 1200, opcionales: 600, ahorro: 500, resto: 93 },
  real: { fijos: 1150.5, opcionales: 725.61, ahorro: 500, resto: 16.89 },
  pct: { fijos: 95.88, opcionales: 120.94, ahorro: 100 },
  ...over,
});

describe('historyRows', () => {
  it('una fila por mes, en el orden recibido, con etiqueta, ruta y colores', () => {
    const rows = historyRows(
      [
        { month: month(202701), summary: summary() },
        {
          month: month(202612, true),
          summary: summary({
            savings: 300,
            real: { fijos: 1300, opcionales: 500, ahorro: 300, resto: -42.1 },
            pct: { fijos: 108.33, opcionales: 83.33, ahorro: 60 },
          }),
        },
      ],
      500,
    );

    expect(rows.map((r) => [r.ym, r.label, r.href, r.closed])).toEqual([
      [202701, 'enero 2027', '/mes/202701', false],
      [202612, 'diciembre 2026', '/mes/202612', true],
    ]);

    expect(rows[0]).toMatchObject({
      resto: 16.89,
      restoTone: 'ok',
      groups: [
        { label: 'Fijos', real: 1150.5, pct: 95.88, tone: 'ok' },
        { label: 'Opcionales', real: 725.61, pct: 120.94, tone: 'bad' },
        { label: 'Ahorro', real: 500, pct: 100, tone: 'ok' },
      ],
    });

    expect(rows[1]).toMatchObject({
      resto: -42.1,
      restoTone: 'bad',
      groups: [
        { label: 'Fijos', tone: 'bad' },
        { label: 'Opcionales', tone: 'ok' },
        { label: 'Ahorro', real: 300, pct: 60, tone: 'bad' },
      ],
    });
  });

  it('sin meses, sin filas', () => {
    expect(historyRows([], 500)).toEqual([]);
  });
});
