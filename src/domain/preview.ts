// Vista previa de "Abrir mes" (spec 03): lo que se verá al abrir, antes de insertar nada.
import { computeSummary } from './budget';
import { r2, sumBy } from './money';
import type { BudgetMap, CalcCategory, GroupTotals, MonthPlan, MonthTotals } from './types';

export interface PlanPreview {
  base: number;
  /** Arrastre (resto del mes anterior), ya con la corrección aplicada. */
  carryOver: number;
  recurringCount: number;
  /** Σ importes de los recurrentes que se crearán como previstos. */
  recurringTotal: number;
  /** Abonos de deudas que entran como previstos (spec 07). */
  debtCount: number;
  /** Σ de sus importes (negativo = ingreso). */
  debtTotal: number;
  /** Esperado del mes: Σ original por grupo, ahorro y resto sin arrastre. */
  expected: GroupTotals;
  /** Gasto esperado: Fijos + Opcionales. */
  expectedSpend: number;
  /** Resto con el que arranca el mes: base + arrastre − totales − ahorro. */
  restoAtOpen: number;
}

/** Resume un `MonthPlan` aplicando las correcciones de base, ahorro y arrastre. */
export function previewPlan(
  plan: MonthPlan,
  categories: readonly CalcCategory[],
  overrides: Partial<MonthTotals> = {},
): PlanPreview {
  const month: MonthTotals = {
    base_income: r2(overrides.base_income ?? plan.month.base_income),
    savings: r2(overrides.savings ?? plan.month.savings),
    carry_over: r2(overrides.carry_over ?? plan.month.carry_over),
  };
  const budgets: BudgetMap = Object.fromEntries(plan.budgets.map((b) => [b.category_id, b]));
  const inPlan = categories.filter((c) => budgets[c.id]);
  const s = computeSummary(month, inPlan, budgets, plan.movements);
  // Las cuotas de una hucha que paga una deuda (spec 07 §9) cuentan como recurrentes.
  const debt = plan.movements.filter((m) => m.debt_payment_id && !m.recurring_id);
  const recurring = plan.movements.filter((m) => !m.debt_payment_id || m.recurring_id);

  return {
    base: s.base,
    carryOver: s.carry,
    recurringCount: recurring.length,
    recurringTotal: sumBy(recurring, (m) => m.amount),
    debtCount: debt.length,
    debtTotal: sumBy(debt, (m) => m.amount),
    expected: s.expected,
    expectedSpend: r2(s.expected.fijos + s.expected.opcionales),
    restoAtOpen: s.real.resto,
  };
}
