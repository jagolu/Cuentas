// Saldo de las huchas: casos F de la spec 06 (spec 01 §7).
import { describe, expect, it } from 'vitest';
import type { JarBalanceMovement, JarBalanceRecurring } from './jarBalance';
import {
  hasJarBalance,
  jarBalance,
  jarBalanceText,
  jarBalances,
  jarGroupBalance,
  jarSettingsText,
  rebaseJarBalance,
  sumJarBalances,
} from './jarBalance';
import type { MovementStatus } from './types';

const jar = (id: string, extra: Partial<JarBalanceRecurring> = {}): JarBalanceRecurring => ({
  id,
  installments: 12,
  deferred: false,
  initial_balance: 0,
  ...extra,
});

const quota = (
  recurring_id: string,
  ym: number,
  status: MovementStatus,
  amount: number,
  debt_payment_id: string | null = null,
): JarBalanceMovement => ({ recurring_id, ym, status, amount, debt_payment_id });

// Datos comunes de la spec 06 §F (meses abiertos: 202611, 202612 y 202701; superhucha Gaticos).
const quasi = jar('quasi', { initial_balance: 45 });
const termi = jar('termi');
const pipeta = jar('pipeta', { installments: 3 });
const pienso = jar('pienso', { installments: 2 });
const gaticos = [quasi, termi, pipeta, pienso];
const movements: JarBalanceMovement[] = [
  quota('quasi', 202611, 'cobrado', 4.5),
  quota('quasi', 202612, 'interno', 4.5),
  quota('quasi', 202701, 'previsto', 4.5),
  quota('termi', 202611, 'cobrado', 4.5),
  quota('termi', 202612, 'interno', 4.5),
  quota('pipeta', 202611, 'cobrado', 6),
  quota('pipeta', 202612, 'previsto', 6),
  quota('pienso', 202612, 'previsto', 36),
  // Un movimiento que no es de ninguna hucha no cuenta.
  quota('netflix', 202612, 'cobrado', 8.99),
];

/** Los movimientos con los cambios de un caso. */
const withChanges = (
  change: (m: JarBalanceMovement) => JarBalanceMovement | null,
): JarBalanceMovement[] => movements.flatMap((m) => change(m) ?? m);

describe('saldo de una hucha', () => {
  it('F1: saldo inicial + cuotas cobradas o internas; el previsto no cuenta', () => {
    expect(jarBalance(quasi, movements, [])).toBe(54);
  });

  it('F2: hasta un mes (el saldo inicial cuenta siempre)', () => {
    expect(jarBalance(quasi, movements, [], 202611)).toBe(49.5);
    expect(jarBalance(quasi, movements, [], 202610)).toBe(45);
  });

  it('F3: una vuelta nueva del contador (1/12) sigue sumando', () => {
    const paid = withChanges((m) =>
      m.recurring_id === 'quasi' && m.ym === 202701 ? { ...m, status: 'cobrado' } : null,
    );
    expect(jarBalance(quasi, paid, [])).toBe(58.5);
  });

  it('F4: cuenta el importe del movimiento, no el del recurrente', () => {
    const edited = withChanges((m) =>
      m.recurring_id === 'quasi' && m.ym === 202612 ? { ...m, amount: 5 } : null,
    );
    expect(jarBalance(quasi, edited, [])).toBe(54.5);
  });

  it('F7b: la línea de la cuota prevista de 202701 aún no cuenta su propia cuota', () => {
    expect(jarBalance(quasi, movements, [], 202612)).toBe(54);
    expect(jarBalance(quasi, movements, [], 202701)).toBe(54);
  });

  it('F8: un pago aplazado no tiene saldo', () => {
    const furbo = jar('furbo', { deferred: true, initial_balance: 10 });
    const cuotas = [quota('furbo', 202611, 'cobrado', 3.2), quota('furbo', 202612, 'cobrado', 3.2)];
    expect(jarBalance(furbo, cuotas, [])).toBeNull();
    expect(hasJarBalance(furbo, [])).toBe(false);
  });

  it('F9: una hucha que paga una deuda no tiene saldo; al desenlazarla, sus cuotas enlazadas siguen sin contar', () => {
    const cesar = jar('cesar', { installments: 10 });
    const cuotas = [
      quota('cesar', 202701, 'cobrado', 25, 'abono-1'),
      quota('cesar', 202702, 'cobrado', 25),
    ];
    expect(jarBalance(cesar, cuotas, [{ recurring_id: 'cesar' }])).toBeNull();
    expect(jarBalance(cesar, cuotas, [{ recurring_id: null }])).toBe(25);
  });

  it('F11: un recurrente sin cuotas no tiene saldo', () => {
    const netflix = jar('netflix', { installments: null });
    expect(jarBalance(netflix, movements, [])).toBeNull();
  });

  it('F12: suma con r2', () => {
    const h = jar('h');
    const cuotas = [1, 2, 3].map((i) => quota('h', 202600 + i, 'interno', 0.1));
    expect(jarBalance(h, cuotas, [])).toBe(0.3);
  });

  it('jarBalances: solo salen las huchas con saldo', () => {
    const furbo = jar('furbo', { deferred: true });
    const map = jarBalances([quasi, termi, furbo], movements, []);
    expect([...map]).toEqual([
      ['quasi', 54],
      ['termi', 9],
    ]);
  });
});

describe('saldo de una superhucha', () => {
  it('F5: Gaticos en 202612', () => {
    expect(jarGroupBalance(gaticos, movements, [], 202612)).toBe(69);
  });

  it('F6: tras "Pagar" como Interno en 202612', () => {
    const paid = withChanges((m) =>
      m.ym === 202612 && m.status === 'previsto' ? { ...m, status: 'interno' } : null,
    );
    expect(jarGroupBalance(gaticos, paid, [], 202612)).toBe(111);
  });

  it('F7: Gaticos en 202611 (solo forman la línea Quasi, Termi y Pipeta)', () => {
    expect(jarGroupBalance([quasi, termi, pipeta], movements, [], 202611)).toBe(60);
  });

  it('F10: sin saldo si ninguna hucha lo tiene; si no, solo suma las que lo tienen', () => {
    const furbo = jar('furbo', { deferred: true });
    const cesar = jar('cesar', { installments: 10 });
    const debts = [{ recurring_id: 'cesar' }];
    expect(jarGroupBalance([furbo], movements, debts, 202612)).toBeNull();
    expect(jarGroupBalance([cesar], movements, debts, 202612)).toBeNull();
    expect(jarGroupBalance([furbo, cesar, termi], movements, debts, 202612)).toBe(9);
  });

  it('sumJarBalances: sin repetir ids y null si ninguno tiene saldo', () => {
    const map = new Map([
      ['quasi', 54],
      ['termi', 9],
    ]);
    expect(sumJarBalances(['quasi', 'termi', 'quasi', 'furbo'], map)).toBe(63);
    expect(sumJarBalances(['furbo'], map)).toBeNull();
    expect(sumJarBalances([], map)).toBeNull();
  });
});

it('texto del saldo', () => {
  expect(jarBalanceText(69)).toBe('Llevas 69,00 €');
  expect(jarBalanceText(1234.5)).toBe('Llevas 1.234,50 €');
});

it('rebaseJarBalance: Quasi 54 con saldo inicial 45 → 50 da 59', () => {
  expect(rebaseJarBalance(54, 45, 50)).toBe(59);
  expect(rebaseJarBalance(0.3, 0.1, 0.2)).toBe(0.4);
});

it('texto en Ajustes: con el contador del mes natural; sin él si está inactiva', () => {
  const r = { installments: 12, start_ym: 202601, active: true };
  expect(jarSettingsText(r, 54, 202612)).toBe('Llevas 54,00 € · 12/12');
  expect(jarSettingsText(r, 54, 202701)).toBe('Llevas 54,00 € · 1/12');
  expect(jarSettingsText({ ...r, active: false }, 54, 202612)).toBe('Llevas 54,00 €');
});

describe('aportaciones extra (spec 07 §11)', () => {
  const extra = (
    jarId: string,
    ym: number,
    status: MovementStatus,
    amount: number,
  ): JarBalanceMovement => ({
    recurring_id: null,
    extra_jar_id: jarId,
    ym,
    status,
    amount,
    debt_payment_id: null,
  });

  it('F14: un gasto cobrado enlazado a Quasi suma a su saldo (y hasta su mes)', () => {
    const withExtra = [...movements, extra('quasi', 202612, 'cobrado', 10)];
    expect(jarBalance(quasi, withExtra, [])).toBe(64);
    expect(jarBalance(quasi, withExtra, [], 202611)).toBe(49.5);
  });

  it('F15: la superhucha también la suma', () => {
    const withExtra = [...movements, extra('quasi', 202612, 'interno', 10)];
    expect(jarGroupBalance(gaticos, withExtra, [], 202612)).toBe(79);
  });

  it('F16: si el gasto pasa a previsto, deja de contar', () => {
    const withExtra = [...movements, extra('quasi', 202612, 'previsto', 10)];
    expect(jarBalance(quasi, withExtra, [])).toBe(54);
  });

  it('F17: una cuota de otro recurrente enlazada como extra cuenta solo en la hucha enlazada', () => {
    // Un movimiento de Netflix (recurrente sin cuotas) enlazado como aportación extra a Termi.
    const netflix: JarBalanceMovement = {
      ...extra('termi', 202612, 'cobrado', 8.99),
      recurring_id: 'netflix',
    };
    expect([...jarBalances([quasi, termi], [...movements, netflix], [])]).toEqual([
      ['quasi', 54],
      ['termi', 17.99],
    ]);
  });
});
