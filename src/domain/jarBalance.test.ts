// Saldo de las huchas: casos F de la spec 06 (spec 01 §7).
import { describe, expect, it } from 'vitest';
import type { JarBalanceMovement, JarBalanceRecurring } from './jarBalance';
import {
  hasJarBalance,
  jarBalance,
  jarBalanceText,
  jarBalances,
  jarGroupBalance,
  jarInitialCounts,
  jarSettingsText,
  rebaseJarBalance,
  sumJarBalances,
} from './jarBalance';
import type { MovementStatus } from './types';

const jar = (id: string, extra: Partial<JarBalanceRecurring> = {}): JarBalanceRecurring => ({
  id,
  installments: 12,
  start_ym: 202601,
  active: true,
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
const termi = jar('termi', { start_ym: 202610 });
const pipeta = jar('pipeta', { installments: 3, start_ym: 202611 });
const pienso = jar('pienso', { installments: 2, start_ym: 202612 });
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
    expect(jarBalance(quasi, movements, [], 202612)).toBe(54);
  });

  it('F2: hasta un mes (el saldo inicial cuenta siempre)', () => {
    expect(jarBalance(quasi, movements, [], 202611)).toBe(49.5);
    expect(jarBalance(quasi, movements, [], 202610)).toBe(45);
  });

  it('F3: una vuelta nueva del contador (1/12) empieza de cero, sin el saldo inicial', () => {
    const paid = withChanges((m) =>
      m.recurring_id === 'quasi' && m.ym === 202701 ? { ...m, status: 'cobrado' } : null,
    );
    expect(jarBalance(quasi, paid, [], 202701)).toBe(4.5);
    // La vuelta anterior no cambia.
    expect(jarBalance(quasi, paid, [], 202612)).toBe(54);
  });

  it('F4: cuenta el importe del movimiento, no el del recurrente', () => {
    const edited = withChanges((m) =>
      m.recurring_id === 'quasi' && m.ym === 202612 ? { ...m, amount: 5 } : null,
    );
    expect(jarBalance(quasi, edited, [], 202612)).toBe(54.5);
  });

  it('F7b: con la cuota 1/12 aún prevista, la vuelta nueva lleva 0', () => {
    expect(jarBalance(quasi, movements, [], 202612)).toBe(54);
    expect(jarBalance(quasi, movements, [], 202701)).toBe(0);
  });

  it('F8: un pago aplazado no tiene saldo', () => {
    const furbo = jar('furbo', { deferred: true, initial_balance: 10 });
    const cuotas = [quota('furbo', 202611, 'cobrado', 3.2), quota('furbo', 202612, 'cobrado', 3.2)];
    expect(jarBalance(furbo, cuotas, [], 202612)).toBeNull();
    expect(hasJarBalance(furbo, [])).toBe(false);
  });

  it('F9: una hucha que paga una deuda no tiene saldo; al desenlazarla, sus cuotas enlazadas siguen sin contar', () => {
    const cesar = jar('cesar', { installments: 10, start_ym: 202701 });
    const cuotas = [
      quota('cesar', 202701, 'cobrado', 25, 'abono-1'),
      quota('cesar', 202702, 'cobrado', 25),
    ];
    expect(jarBalance(cesar, cuotas, [{ recurring_id: 'cesar' }], 202702)).toBeNull();
    expect(jarBalance(cesar, cuotas, [{ recurring_id: null }], 202702)).toBe(25);
  });

  it('F11: un recurrente sin cuotas no tiene saldo', () => {
    const netflix = jar('netflix', { installments: null });
    expect(jarBalance(netflix, movements, [], 202612)).toBeNull();
  });

  it('F12: suma con r2', () => {
    const h = jar('h');
    const cuotas = [1, 2, 3].map((i) => quota('h', 202600 + i, 'interno', 0.1));
    expect(jarBalance(h, cuotas, [], 202612)).toBe(0.3);
  });

  it('jarBalances: solo salen las huchas con saldo', () => {
    const furbo = jar('furbo', { deferred: true });
    const map = jarBalances([quasi, termi, furbo], movements, [], 202612);
    expect([...map]).toEqual([
      ['quasi', 54],
      ['termi', 9],
    ]);
  });
});

describe('vueltas del contador', () => {
  it('F18: el saldo inicial es de la vuelta anterior aunque la primera cuota apuntada sea la 1/12', () => {
    const q = jar('q', { initial_balance: 54 });
    const cuota = (status: MovementStatus) => [quota('q', 202701, status, 4.5)];
    expect(jarBalance(q, cuota('previsto'), [], 202701)).toBe(0);
    expect(jarBalance(q, cuota('cobrado'), [], 202701)).toBe(4.5);
    expect(jarInitialCounts(q, cuota('cobrado'), 202701)).toBe(false);
    expect(jarInitialCounts(q, cuota('cobrado'), 202612)).toBe(true);
  });

  it('F19: en una hucha que empieza, el saldo inicial y lo aportado antes son de la primera vuelta', () => {
    const q = jar('q', { installments: 3, start_ym: 202701, initial_balance: 20 });
    const extra = { ...quota('x', 202612, 'cobrado', 30), recurring_id: null, extra_jar_id: 'q' };
    const all = [
      extra,
      ...[202701, 202702, 202703, 202704].map((ym) => quota('q', ym, 'cobrado', 6)),
    ];
    expect(jarBalance(q, [], [], 202612)).toBe(20);
    expect(jarBalance(q, all, [], 202612)).toBe(50);
    expect(jarBalance(q, all, [], 202703)).toBe(68);
    expect(jarBalance(q, all, [], 202704)).toBe(6);
  });

  it('F20: en Ajustes cuentan las cuotas adelantadas de la vuelta actual, no las de la siguiente', () => {
    const all = [202611, 202612, 202701, 202702].map((ym) => quota('pipeta', ym, 'cobrado', 6));
    expect(jarBalance(pipeta, all, [], 202612, 'vuelta')).toBe(18);
    expect(jarBalance(pipeta, all, [], 202612)).toBe(12);
    expect(jarBalance(pipeta, all, [], 202702, 'vuelta')).toBe(6);
  });

  it('F21: una hucha inactiva se queda en la vuelta de su última aportación', () => {
    expect(jarBalance({ ...quasi, active: false }, movements, [], 202703)).toBe(54);
    expect(jarBalance({ ...quasi, active: false }, [], [], 202703)).toBe(45);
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
    const cesar = jar('cesar', { installments: 10, start_ym: 202701 });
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
  expect(jarSettingsText(r, 4.5, 202701)).toBe('Llevas 4,50 € · 1/12');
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
    expect(jarBalance(quasi, withExtra, [], 202612)).toBe(64);
    expect(jarBalance(quasi, withExtra, [], 202611)).toBe(49.5);
  });

  it('F15: la superhucha también la suma', () => {
    const withExtra = [...movements, extra('quasi', 202612, 'interno', 10)];
    expect(jarGroupBalance(gaticos, withExtra, [], 202612)).toBe(79);
  });

  it('F16: si el gasto pasa a previsto, deja de contar', () => {
    const withExtra = [...movements, extra('quasi', 202612, 'previsto', 10)];
    expect(jarBalance(quasi, withExtra, [], 202612)).toBe(54);
  });

  it('F17: una cuota de otro recurrente enlazada como extra cuenta solo en la hucha enlazada', () => {
    // Un movimiento de Netflix (recurrente sin cuotas) enlazado como aportación extra a Termi.
    const netflix: JarBalanceMovement = {
      ...extra('termi', 202612, 'cobrado', 8.99),
      recurring_id: 'netflix',
    };
    expect([...jarBalances([quasi, termi], [...movements, netflix], [], 202612)]).toEqual([
      ['quasi', 54],
      ['termi', 17.99],
    ]);
  });
});
