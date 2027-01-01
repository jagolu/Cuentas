// Cálculo por categoría y resumen del mes. Portado de docs/reference/logic.js (validado contra el Excel).
//  - Lo previsto que no has gastado aún cuenta como gastado: total = gastado + max(0, previsión − gastado).
//  - Categorías con el mismo "pool" comparten presupuesto: si una se pasa, se come lo que le sobra a la otra.
//  - Resto = Base + arrastre del mes anterior − Fijos − Opcionales − Ahorro.
import { r2, sumBy } from './money';
import type {
  BudgetMap,
  CalcCategory,
  CalcMovement,
  CategoryRow,
  Group,
  MonthTotals,
  PoolInfo,
  Summary,
} from './types';

/**
 * Calcula spent, remaining, extra, covered y total de cada categoría, y el resumen de cada bolsa.
 * Las categorías deben venir ordenadas por `sort`: dentro de una bolsa el exceso se reparte en ese orden.
 */
export function computeCategories<C extends CalcCategory>(
  categories: readonly C[],
  budgets: BudgetMap,
  movements: readonly CalcMovement[],
): { rows: CategoryRow<C>[]; pools: Record<string, PoolInfo> } {
  const spentBy: Record<string, number> = {};
  const forecastBy: Record<string, number> = {};
  for (const m of movements) {
    spentBy[m.category_id] = r2((spentBy[m.category_id] ?? 0) + Number(m.amount));
    if (m.status === 'previsto') {
      forecastBy[m.category_id] = r2((forecastBy[m.category_id] ?? 0) + Number(m.amount));
    }
  }

  const rows: CategoryRow<C>[] = categories.map((c) => {
    const b = budgets[c.id] ?? { original: 0, prevision: 0 };
    return {
      ...c,
      original: r2(b.original),
      prevision: r2(b.prevision),
      spent: spentBy[c.id] ?? 0,
      pending: forecastBy[c.id] ?? 0,
      remaining: 0,
      extra: 0,
      covered: 0,
      total: 0,
    };
  });

  // Sin bolsa. Solo las categorías con presupuesto propio tienen línea "(PREV)";
  // las que son pura suma (Ajustes, Común, Mensualidades…) no, aunque su total sea negativo.
  for (const r of rows) {
    if (r.pool) continue;
    const tracked = Number(r.budget) > 0 || r.prevision > 0;
    r.remaining = tracked ? r2(Math.max(0, r.prevision - r.spent)) : 0;
    r.extra = r2(Math.max(0, r.spent - r.original));
  }

  // Con bolsa
  const byPool: Record<string, CategoryRow<C>[]> = {};
  for (const r of rows) if (r.pool) (byPool[r.pool] ??= []).push(r);

  const pools: Record<string, PoolInfo> = {};
  for (const [name, members] of Object.entries(byPool)) {
    const P = sumBy(members, (m) => m.prevision);
    const S = sumBy(members, (m) => m.spent);
    const O = sumBy(members, (m) => m.original);
    if (S <= P) {
      let excess = sumBy(members, (m) => Math.max(0, m.spent - m.prevision));
      for (const m of members) {
        if (m.spent > m.prevision) {
          m.remaining = 0;
          m.covered = r2(m.spent - m.prevision);
          continue;
        }
        const own = r2(m.prevision - m.spent);
        const take = Math.min(own, excess);
        m.remaining = r2(own - take);
        excess = r2(excess - take);
      }
    } else {
      for (const m of members) m.remaining = 0;
    }
    const poolExtra = r2(Math.max(0, S - O));
    if (poolExtra > 0) {
      // Reparte el exceso entre las que se pasan de su original
      let left = poolExtra;
      for (const m of members) {
        const over = r2(Math.max(0, m.spent - m.original));
        const e = Math.min(over, left);
        m.extra = r2(e);
        left = r2(left - e);
      }
    }
    pools[name] = {
      name,
      members: members.map((m) => m.id),
      prevision: P,
      spent: S,
      original: O,
      extra: poolExtra,
    };
  }

  for (const r of rows) r.total = r2(r.spent + r.remaining);
  return { rows, pools };
}

/** Resumen del mes: Expected (con `original`) frente a Real (con `total`). */
export function computeSummary<C extends CalcCategory>(
  month: MonthTotals,
  categories: readonly C[],
  budgets: BudgetMap,
  movements: readonly CalcMovement[],
): Summary<C> {
  const { rows, pools } = computeCategories(categories, budgets, movements);
  const base = r2(month.base_income);
  const savings = r2(month.savings);
  const carry = r2(month.carry_over);
  const by = (g: Group) => rows.filter((r) => r.grp === g);

  const expFijos = sumBy(by('fijo'), (r) => r.original);
  const expOpcionales = sumBy(by('opcional'), (r) => r.original);
  const realFijos = sumBy(by('fijo'), (r) => r.total);
  const realOpcionales = sumBy(by('opcional'), (r) => r.total);

  const pendingTotal = sumBy(
    movements.filter((m) => m.status === 'previsto'),
    (m) => m.amount,
  );
  // Sin previstos, ni gastos ni ingresos. Es resto + previsto sin cobrar + presupuesto sin gastar.
  const settled = sumBy(
    movements.filter((m) => m.status !== 'previsto'),
    (m) => m.amount,
  );
  const available = r2(base + carry - savings - settled);

  const pct = (x: number) => (base ? r2((x * 100) / base) : 0);

  return {
    base,
    carry,
    savings,
    rows,
    pools,
    expected: {
      fijos: expFijos,
      opcionales: expOpcionales,
      ahorro: savings,
      resto: r2(base - expFijos - expOpcionales - savings),
    },
    real: {
      fijos: realFijos,
      opcionales: realOpcionales,
      ahorro: savings,
      // El arrastre funciona como la casilla B70: si sobró, suma; si me pasé, resta.
      resto: r2(base + carry - realFijos - realOpcionales - savings),
    },
    pct: { fijos: pct(realFijos), opcionales: pct(realOpcionales), ahorro: pct(savings) },
    toMainAccount: r2(
      base -
        sumBy(
          rows.filter((r) => r.external),
          (r) => r.total,
        ),
    ),
    pendingTotal,
    budgetLeft: sumBy(rows, (r) => r.remaining),
    available,
    unassigned: r2(available - pendingTotal),
  };
}
