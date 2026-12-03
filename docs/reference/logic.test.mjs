// node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeCategories, computeSummary, planNewMonth, installmentNumber, ymAdd, parseAmount, r2 } from './logic.js';
import { SEED_SETTINGS, SEED_CATEGORIES, SEED_RECURRING } from './seed.js';

const cats = SEED_CATEGORIES.map((c) => ({ ...c, id: c.key, active: true }));
const recs = SEED_RECURRING.map((r, i) => ({ ...r, id: 'r' + i, category_id: r.cat, active: true }));

function openMonth(ym, extra = {}) {
  const plan = planNewMonth({ ym, settings: { ...SEED_SETTINGS, ...extra.settings }, categories: cats, recurring: recs, previousResto: extra.carry || 0 });
  const budgets = Object.fromEntries(plan.budgets.map((b) => [b.category_id, b]));
  return { ...plan, budgetsMap: budgets };
}

test('Plantilla Default: Expected y Reality coinciden con el Excel', () => {
  const m = openMonth(202612);
  const s = computeSummary(m.month, cats, m.budgetsMap, m.movements);
  assert.equal(s.expected.fijos, 1428.61);      // U101 / V9
  assert.equal(s.expected.opcionales, 447.5);   // U100 / V11
  assert.equal(s.real.fijos, 1428.61);          // V19
  assert.equal(s.real.opcionales, 447.5);       // V21
  assert.equal(s.real.resto, 16.89);            // V25
  assert.equal(s.toMainAccount, 1535);          // H8 Caixa
  assert.equal(s.pct.ahorro, 20.89);            // P5
  const gato = s.rows.find((r) => r.id === 'gato');
  assert.equal(gato.remaining, 5.76);           // R70
});

test('Contadores de huchas en diciembre 2026', () => {
  const m = openMonth(202612);
  const c = m.movements.map((x) => x.concept);
  for (const want of ['Hucha vacuna Quasi (12/12)', 'Hucha vacuna Termi (3/12)', 'Hucha pipeta trimestral (2/3)',
                      'Hucha pienso (1/2)', 'Amazon (12/12)', 'Furbo (4/12)', 'Crunchyroll (7/12)']) {
    assert.ok(c.includes(want), want);
  }
  const ene = openMonth(202701).movements.map((x) => x.concept);
  assert.ok(ene.includes('Hucha vacuna Quasi (1/12)'));
  assert.ok(ene.includes('Hucha pienso (2/2)'));
  assert.equal(installmentNumber(202611, 202612, 2), 2); // antes del inicio también cicla
  assert.equal(ymAdd(202612, 1), 202701);
});

// Fórmulas IFS de B51/F51 del Excel, transcritas tal cual
function sheetPair(sA, sB, pA, pB) {
  if (sA + sB <= pA + pB) {
    let a, b;
    if (sB <= pB && sA <= pA) { a = pA - sA; b = pB - sB; }
    else if (sB <= pB && sA > pA) { a = 0; b = (pB - sB) + (pA - sA); }
    else if (sB > pB && sA <= pA) { a = (pA - sA) + (pB - sB); b = 0; }
    return [r2(a), r2(b)];
  }
  return [0, 0];
}

test('Bolsas compartidas: igual que las fórmulas IFS del Excel (5000 casos aleatorios)', () => {
  const rnd = (max) => Math.round(Math.random() * max * 100) / 100;
  for (let i = 0; i < 5000; i++) {
    const pA = rnd(150), pB = rnd(80), sA = rnd(200) - 20, sB = rnd(120) - 20;
    const c = [{ id: 'a', grp: 'opcional', pool: 'x' }, { id: 'b', grp: 'opcional', pool: 'x' }];
    const b = { a: { original: pA, prevision: pA }, b: { original: pB, prevision: pB } };
    const mv = [{ category_id: 'a', amount: sA, status: 'cobrado' }, { category_id: 'b', amount: sB, status: 'cobrado' }];
    const { rows } = computeCategories(c, b, mv);
    const [ea, eb] = sheetPair(sA, sB, pA, pB);
    assert.equal(rows[0].remaining, ea, JSON.stringify({ pA, pB, sA, sB }));
    assert.equal(rows[1].remaining, eb, JSON.stringify({ pA, pB, sA, sB }));
  }
});

test('Diciembre 2026 real: Resto = −57,68 como en el Excel', () => {
  const m = openMonth(202612, { settings: { savings_default: 300 }, carry: 134.38 }); // resto de noviembre
  let mv = m.movements.filter((x) => x.concept !== 'Ahorro por si acaso');           // en dic. lo quitaste
  mv = mv.map((x) => (x.concept === 'Gasto común Caixa' ? { ...x, amount: 448, status: 'cobrado' } : x));
  const add = (cat, arr, status = 'cobrado') => arr.forEach((a) => mv.push({ category_id: cat, amount: a, status }));
  add('jueguitos', [112.96, 55.17, 50.97, 7]);
  add('javiotros', [21.78, 8.99, -44.99, 44.99, -36.99, 37]);
  add('fuera', [15.95, 3.27, 2.63]);
  add('cafes', [1, 1.89, 1.6, 2, 2]);
  add('ajustes', [-200, -5.44, -350, -50, 96, 55.06, -55.06]);
  add('ajustes', [150, 300], 'previsto');
  add('necesarios', [-999, -383, -153.51, 1535.51, -100, 100.19, 146, -56, -23.97, 3]);
  add('necesarios', [61.54], 'previsto');
  add('inutiles', [7.15, 50.71, -100, 32.56, 29.69, 115.86, 49.99, 24.07, 11.99, 50]);
  add('inutiles', [-10], 'previsto');
  add('gato', [19.5], 'previsto'); // pipeta noviembre
  add('mensO', [1.99]);

  const s = computeSummary(m.month, cats, m.budgetsMap, mv);
  assert.equal(s.real.opcionales, 738.39);                 // V21
  assert.equal(r2(s.real.fijos - s.carry), 1412.29);       // V19 (el Excel mete el arrastre dentro de Fijos)
  assert.equal(s.real.resto, -57.68);                      // V25
  const javi = s.pools['Javi'];
  assert.equal(javi.extra, 126.88);                        // G51 "EXTRA-->126,88"
});

test('parseAmount acepta formato español', () => {
  assert.equal(parseAmount('1.234,56'), 1234.56);
  assert.equal(parseAmount('12,5'), 12.5);
  assert.equal(parseAmount('-8.01'), -8.01);
  assert.equal(parseAmount('20 €'), 20);
  assert.ok(Number.isNaN(parseAmount('')));
});
