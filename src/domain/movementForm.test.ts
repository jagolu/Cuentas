import { describe, expect, it } from 'vitest';
import {
  amountForKindChange,
  chargedDate,
  dateForStatusChange,
  defaultMovementDate,
  emptyMovementForm,
  kindForAmountChange,
  monthDateRange,
  movementToForm,
  parseMovementForm,
  uniqueConcepts,
} from './movementForm';
import type { MovementFormValues } from './movementForm';

describe('defaultMovementDate', () => {
  it('hoy si cae dentro del mes', () => {
    expect(defaultMovementDate(202612, new Date(2026, 11, 3))).toBe('2026-12-03');
  });

  it('el día 1 si hoy es de otro mes (antes o después)', () => {
    expect(defaultMovementDate(202701, new Date(2026, 11, 3))).toBe('2027-01-01');
    expect(defaultMovementDate(202611, new Date(2026, 11, 3))).toBe('2026-11-01');
  });
});

describe('chargedDate · un previsto que pasa a cobrado', () => {
  it('toma la fecha de hoy si hoy cae en su mes', () => {
    expect(chargedDate('2026-12-02', new Date(2026, 11, 9))).toBe('2026-12-09');
  });

  it('si hoy es de otro mes, se queda la fecha que tenía', () => {
    expect(chargedDate('2026-11-28', new Date(2026, 11, 9))).toBe('2026-11-28');
    expect(chargedDate('2027-01-05', new Date(2026, 11, 9))).toBe('2027-01-05');
  });
});

describe('dateForStatusChange', () => {
  const today = new Date(2026, 11, 9);

  it('de previsto a cobrado: hoy', () => {
    expect(dateForStatusChange('previsto', 'cobrado', '2026-12-02', today)).toBe('2026-12-09');
  });

  it('cualquier otro cambio no toca la fecha', () => {
    expect(dateForStatusChange('previsto', 'interno', '2026-12-02', today)).toBe('2026-12-02');
    expect(dateForStatusChange('cobrado', 'previsto', '2026-12-02', today)).toBe('2026-12-02');
    expect(dateForStatusChange('interno', 'cobrado', '2026-12-02', today)).toBe('2026-12-02');
  });
});

describe('monthDateRange', () => {
  it('del día 1 al último día del mes (bisiestos incluidos)', () => {
    expect(monthDateRange(202612)).toEqual({ min: '2026-12-01', max: '2026-12-31' });
    expect(monthDateRange(202802)).toEqual({ min: '2028-02-01', max: '2028-02-29' });
    expect(monthDateRange(202702)).toEqual({ min: '2027-02-01', max: '2027-02-28' });
  });
});

const form = (v: Partial<MovementFormValues> = {}): MovementFormValues => ({
  ...emptyMovementForm('gato', '2026-12-03'),
  amount: '49,99',
  concept: '  amazon ana 2 ',
  ...v,
});

describe('kindForAmountChange · el signo del importe mueve el interruptor', () => {
  it('al escribir "-" se activa Ingreso', () => {
    expect(kindForAmountChange('', '-', 'gasto')).toBe('ingreso');
    expect(kindForAmountChange('8', '-8', 'gasto')).toBe('ingreso');
  });

  it('seguir escribiendo un negativo mantiene Ingreso', () => {
    expect(kindForAmountChange('-8', '-8,5', 'ingreso')).toBe('ingreso');
  });

  it('al quitar el "-" de "-8" se activa Gasto', () => {
    expect(kindForAmountChange('-8', '8', 'ingreso')).toBe('gasto');
    expect(kindForAmountChange('-12,50', '12,50', 'ingreso')).toBe('gasto');
  });

  it('borrar el "-" sin dejar número no cambia nada (aún no es positivo)', () => {
    expect(kindForAmountChange('-', '', 'ingreso')).toBe('ingreso');
    expect(kindForAmountChange('-0', '0', 'ingreso')).toBe('ingreso');
  });

  it('elegir Ingreso a mano y escribir "8" lo respeta', () => {
    expect(kindForAmountChange('', '8', 'ingreso')).toBe('ingreso');
    expect(kindForAmountChange('8', '85', 'ingreso')).toBe('ingreso');
  });
});

describe('amountForKindChange · tocar el interruptor a mano', () => {
  it('pasar a Gasto con "-8" escrito quita el "-"', () => {
    expect(amountForKindChange('-8', 'gasto')).toBe('8');
    expect(amountForKindChange(' - 12,50', 'gasto')).toBe('12,50');
  });

  it('en el resto de casos el texto no cambia', () => {
    expect(amountForKindChange('8', 'gasto')).toBe('8');
    expect(amountForKindChange('8', 'ingreso')).toBe('8');
    expect(amountForKindChange('-8', 'ingreso')).toBe('-8');
  });
});

describe('parseMovementForm', () => {
  it('formulario nuevo: Gasto y Cobrado por defecto', () => {
    expect(emptyMovementForm('gato', '2026-12-03')).toEqual({
      amount: '',
      kind: 'gasto',
      concept: '',
      category_id: 'gato',
      date: '2026-12-03',
      status: 'cobrado',
    });
  });

  it('gasto de 49,99 €: importe positivo y concepto recortado', () => {
    expect(parseMovementForm(form(), 202612)).toEqual({
      ok: true,
      value: {
        amount: 49.99,
        concept: 'amazon ana 2',
        category_id: 'gato',
        date: '2026-12-03',
        status: 'cobrado',
      },
    });
  });

  it('ingreso: se guarda en negativo (devolución de 8 €)', () => {
    const r = parseMovementForm(form({ amount: '8', kind: 'ingreso' }), 202612);
    expect(r.ok && r.value.amount).toBe(-8);
  });

  it('el interruptor manda sobre el signo escrito: Ingreso + "-8" → −8, Gasto + "-8" → 8', () => {
    const r = parseMovementForm(form({ amount: '-8', kind: 'ingreso' }), 202612);
    expect(r.ok && r.value.amount).toBe(-8);
    const r2 = parseMovementForm(form({ amount: '-8' }), 202612);
    expect(r2.ok && r2.value.amount).toBe(8);
  });

  it('acepta 1.234,56 y redondea', () => {
    const r = parseMovementForm(form({ amount: '1.234,567', status: 'previsto' }), 202612);
    expect(r.ok && r.value).toMatchObject({ amount: 1234.57, status: 'previsto' });
  });

  it('errores: importe vacío o 0, concepto vacío, sin categoría y fecha de otro mes', () => {
    const r = parseMovementForm(
      form({ amount: '0', concept: '   ', category_id: '', date: '2027-01-01' }),
      202612,
    );
    expect(r).toEqual({
      ok: false,
      errors: {
        amount: 'El importe no puede ser 0.',
        concept: 'Escribe un concepto.',
        category_id: 'Elige una categoría.',
        date: 'La fecha debe ser de diciembre 2026.',
      },
    });
    const r2 = parseMovementForm(form({ amount: '', date: '' }), 202612);
    expect(r2.ok === false && r2.errors).toEqual({
      amount: 'Escribe un importe.',
      date: 'La fecha debe ser de diciembre 2026.',
    });
  });
});

describe('movementToForm', () => {
  it('un ingreso de −8 se edita como Ingreso con "8,00"', () => {
    expect(
      movementToForm({
        amount: -8,
        concept: 'Devolución',
        category_id: 'fuera',
        date: '2026-12-09',
        status: 'cobrado',
      }),
    ).toEqual({
      amount: '8,00',
      kind: 'ingreso',
      concept: 'Devolución',
      category_id: 'fuera',
      date: '2026-12-09',
      status: 'cobrado',
    });
  });

  it('ida y vuelta: un previsto de 1.510,35 € se vuelve a leer igual', () => {
    const m = {
      amount: 1510.35,
      concept: 'Común',
      category_id: 'comun',
      date: '2026-12-01',
      status: 'previsto' as const,
    };
    expect(parseMovementForm(movementToForm(m), 202612)).toEqual({ ok: true, value: m });
  });
});

describe('uniqueConcepts', () => {
  it('sin repetidos (sin distinguir mayúsculas), el más reciente primero y sin vacíos', () => {
    expect(
      uniqueConcepts([
        { concept: 'Mercadona', created_at: '2026-12-01T10:00:00Z' },
        { concept: 'Netflix', created_at: '2026-12-02T10:00:00Z' },
        { concept: 'mercadona ', created_at: '2026-12-03T10:00:00Z' },
        { concept: '  ', created_at: '2026-12-04T10:00:00Z' },
        { concept: 'Amazon', created_at: '2026-11-15T10:00:00Z' },
      ]),
    ).toEqual(['mercadona', 'Netflix', 'Amazon']);
  });

  it('limita el número de sugerencias', () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({
      concept: `c${i}`,
      created_at: `2026-12-${String(i + 1).padStart(2, '0')}`,
    }));
    expect(uniqueConcepts(rows, 3)).toEqual(['c9', 'c8', 'c7']);
  });
});
