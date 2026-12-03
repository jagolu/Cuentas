// Lógica de cálculo, sin dependencias. Reproduce la del Excel:
//  - Cada categoría tiene presupuesto ORIGINAL (con el que se abre el mes) y PREVISIÓN (ajustable).
//  - Lo previsto que no has gastado aún cuenta como gastado: total = gastado + max(0, previsión − gastado).
//  - Categorías con el mismo "pool" comparten presupuesto: si una se pasa, se come lo que le sobra a la otra.
//  - Resto = Base + arrastre del mes anterior − Fijos − Opcionales − Ahorro.

export const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const sum = (arr, f = (x) => x) => r2(arr.reduce((a, x) => a + Number(f(x) || 0), 0));

// ---------- Fechas tipo 202612 ----------
export const ymToIndex = (ym) => Math.floor(ym / 100) * 12 + ((ym % 100) - 1);
export const indexToYm = (i) => Math.floor(i / 12) * 100 + (i % 12) + 1;
export const ymAdd = (ym, n) => indexToYm(ymToIndex(ym) + n);
const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
export const ymLabel = (ym) => `${MESES[(ym % 100) - 1]} ${Math.floor(ym / 100)}`;
export const ymFromDate = (d = new Date()) => d.getFullYear() * 100 + d.getMonth() + 1;
export const ymFirstDay = (ym) => `${Math.floor(ym / 100)}-${String(ym % 100).padStart(2, '0')}-01`;

// ---------- Huchas / anualidades: "(3/12)" ----------
export function installmentNumber(ym, startYm, n) {
  if (!n || !startYm) return null;
  const d = ymToIndex(ym) - ymToIndex(startYm);
  return (((d % n) + n) % n) + 1;
}
export function recurringConcept(rec, ym) {
  const k = installmentNumber(ym, rec.start_ym, rec.installments);
  return k ? `${rec.concept} (${k}/${rec.installments})` : rec.concept;
}

// ---------- Cálculo por categoría ----------
// categories: [{id, name, grp, pool, external, sort}]
// budgets:    {[category_id]: {original, prevision}}
// movements:  [{category_id, amount, status}]
export function computeCategories(categories, budgets, movements) {
  const spentBy = {};
  const forecastBy = {};
  for (const m of movements) {
    spentBy[m.category_id] = r2((spentBy[m.category_id] || 0) + Number(m.amount));
    if (m.status === 'previsto') forecastBy[m.category_id] = r2((forecastBy[m.category_id] || 0) + Number(m.amount));
  }

  const rows = categories.map((c) => {
    const b = budgets[c.id] || { original: 0, prevision: 0 };
    const spent = spentBy[c.id] || 0;
    return {
      ...c,
      original: r2(b.original),
      prevision: r2(b.prevision),
      spent,                          // incluye lo previsto (naranja)
      pending: forecastBy[c.id] || 0, // parte de "spent" que aún no se ha cobrado
      remaining: 0,                   // la línea "(PREV)" automática
      extra: 0,                       // "EXTRA-->" respecto al presupuesto original
      covered: 0,                     // lo que se pasa pero lo cubre la otra categoría del pool
      total: 0,
    };
  });

  // Sin pool. Solo las categorías con presupuesto propio tienen línea "(PREV)";
  // las que son pura suma (Ajustes, Común, Mensualidades…) no, aunque su total sea negativo.
  for (const r of rows.filter((r) => !r.pool)) {
    const tracked = Number(r.budget) > 0 || r.prevision > 0;
    r.remaining = tracked ? r2(Math.max(0, r.prevision - r.spent)) : 0;
    r.extra = r2(Math.max(0, r.spent - r.original));
  }

  // Con pool
  const pools = {};
  for (const r of rows.filter((r) => r.pool)) (pools[r.pool] ||= []).push(r);
  const poolInfo = {};
  for (const [name, members] of Object.entries(pools)) {
    const P = sum(members, (m) => m.prevision);
    const S = sum(members, (m) => m.spent);
    const O = sum(members, (m) => m.original);
    if (S <= P) {
      let excess = sum(members, (m) => Math.max(0, m.spent - m.prevision));
      for (const m of members) {
        if (m.spent > m.prevision) { m.remaining = 0; m.covered = r2(m.spent - m.prevision); continue; }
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
    poolInfo[name] = { name, members: members.map((m) => m.id), prevision: P, spent: S, original: O, extra: poolExtra };
  }

  for (const r of rows) r.total = r2(r.spent + r.remaining);
  return { rows, pools: poolInfo };
}

// ---------- Resumen del mes (Expected vs Reality) ----------
export function computeSummary(month, categories, budgets, movements) {
  const { rows, pools } = computeCategories(categories, budgets, movements);
  const base = r2(month.base_income);
  const savings = r2(month.savings);
  const carry = r2(month.carry_over);
  const by = (g) => rows.filter((r) => r.grp === g);

  const expected = {
    fijos: sum(by('fijo'), (r) => r.original),
    opcionales: sum(by('opcional'), (r) => r.original),
    ahorro: savings,
  };
  expected.resto = r2(base - expected.fijos - expected.opcionales - expected.ahorro);

  const real = {
    fijos: sum(by('fijo'), (r) => r.total),
    opcionales: sum(by('opcional'), (r) => r.total),
    ahorro: savings,
  };
  // El arrastre funciona como la casilla B70: si sobró, suma; si me pasé, resta.
  real.resto = r2(base + carry - real.fijos - real.opcionales - real.ahorro);

  const pct = (x) => (base ? r2((x * 100) / base) : 0);
  const external = sum(rows.filter((r) => r.external), (r) => r.total);

  return {
    base, carry, savings,
    rows, pools,
    expected, real,
    pct: { fijos: pct(real.fijos), opcionales: pct(real.opcionales), ahorro: pct(savings) },
    toMainAccount: r2(base - external),            // "Caixa" = Base − Caja Rural
    pendingTotal: sum(movements.filter((m) => m.status === 'previsto'), (m) => m.amount),
    budgetLeft: sum(rows, (r) => r.remaining),     // previsto pero aún sin apuntar
  };
}

// ---------- Abrir un mes nuevo ----------
// Devuelve lo que hay que insertar: el mes, sus presupuestos y los movimientos previstos.
export function planNewMonth({ ym, settings, categories, recurring, previousResto = 0 }) {
  const active = categories.filter((c) => c.active !== false);
  const recs = recurring.filter((r) => r.active !== false && active.some((c) => c.id === r.category_id));

  const month = {
    ym,
    base_income: r2(settings.base_income),
    savings: r2(settings.savings_default),
    carry_over: r2(previousResto),
    closed: false,
  };

  const budgets = active.map((c) => {
    const recSum = sum(recs.filter((r) => r.category_id === c.id), (r) => r.amount);
    // original: lo que se espera gastar en total (para "Expected").
    // prevision: solo el presupuesto "libre" de la categoría. Las categorías que son pura suma
    // de recurrentes (Común, Mensualidades…) no tienen línea "(PREV)", igual que en el Excel.
    const budget = r2(Number(c.budget) || 0);
    const original = r2(Math.max(budget, recSum));
    return { category_id: c.id, original, prevision: budget };
  });

  const date = ymFirstDay(ym);
  const movements = recs
    .slice()
    .sort((a, b) => (a.sort || 0) - (b.sort || 0))
    .map((r) => ({
      category_id: r.category_id,
      date,
      amount: r2(r.amount),
      concept: recurringConcept(r, ym),
      status: 'previsto',
      recurring_id: r.id,
    }));

  return { month, budgets, movements };
}

// ---------- Formato ----------
const fmt = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const eur = (n) => `${fmt.format(Number(n) || 0)} €`;
export const parseAmount = (s) => {
  if (typeof s === 'number') return s;
  const t = String(s ?? '').trim().replace(/\s|€/g, '');
  if (!t) return NaN;
  // "1.234,56" → 1234.56 ; "12,5" → 12.5 ; "12.5" → 12.5
  const norm = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  return Number(norm);
};
