import { describe, expect, it } from 'vitest';
import { MemoryRepo } from './MemoryRepo';
import { saveMonthCategory } from './monthCategory';

/** Diciembre con Base 2.000 €, sin ahorro y una categoría de siempre (Cafés, 30 €). */
async function setup() {
  const repo = new MemoryRepo();
  await repo.saveSettings({ base_income: 2000, savings_default: 0 });
  const cafes = await repo.saveCategory({
    name: 'Cafés',
    grp: 'opcional',
    budget: 30,
    pool: null,
    external: false,
    sort: 1,
    active: true,
  });
  const dic = await repo.openMonth(202612);
  return { repo, cafes, dic };
}

describe('categorías del mes', () => {
  it('Viaje de 150 € en diciembre: cuenta en el resto y se reparte en varios gastos', async () => {
    const { repo, dic } = await setup();
    const before = await repo.monthData(dic);
    const viaje = await saveMonthCategory(
      repo,
      dic.id,
      { name: 'Viaje', grp: 'opcional', budget: 150 },
      before.categories,
    );

    const data = await repo.monthData(dic);
    const row = data.summary.rows.find((r) => r.id === viaje)!;
    expect(row).toMatchObject({ month_id: dic.id, original: 150, prevision: 150, sort: 2 });
    // 2.000 − 30 (Cafés) − 150 (Viaje) = 1.820
    expect(data.summary.expected.resto).toBe(1820);

    for (const [amount, concept] of [
      [60, 'Hotel'],
      [35.5, 'Gasolina'],
    ] as const) {
      await repo.saveMovement({
        month_id: dic.id,
        category_id: viaje,
        date: '2026-12-10',
        amount,
        concept,
        status: 'cobrado',
        recurring_id: null,
      });
    }
    const after = (await repo.monthData(dic)).summary.rows.find((r) => r.id === viaje)!;
    expect(after).toMatchObject({ spent: 95.5, remaining: 54.5, total: 150 });
  });

  it('no sale en Ajustes ni en el mes siguiente, y se borra con su mes', async () => {
    const { repo, cafes, dic } = await setup();
    const viaje = await saveMonthCategory(
      repo,
      dic.id,
      { name: 'Viaje', grp: 'opcional', budget: 150 },
      [],
    );

    const { plan } = await repo.previewNewMonth(202701);
    expect(plan.budgets.map((b) => b.category_id)).toEqual([cafes]);
    const ene = await repo.openMonth(202701);
    expect((await repo.monthData(ene)).categories.map((c) => c.name)).toEqual(['Cafés']);

    await repo.deleteMonth(dic.id);
    expect((await repo.listCategories()).map((c) => c.id)).not.toContain(viaje);
  });

  it('al editarla sin cambiar el presupuesto no pisa el previsto ajustado a mano', async () => {
    const { repo, dic } = await setup();
    const id = await saveMonthCategory(
      repo,
      dic.id,
      { name: 'Viaje', grp: 'opcional', budget: 150 },
      [],
    );
    await repo.saveBudget(dic.id, id, { prevision: 120 });
    const existing = (await repo.listCategories()).find((c) => c.id === id)!;

    await saveMonthCategory(
      repo,
      dic.id,
      { name: 'Viaje a Oporto', grp: 'opcional', budget: 150 },
      [],
      existing,
    );
    let data = await repo.monthData(dic);
    expect(data.categories.find((c) => c.id === id)).toMatchObject({
      name: 'Viaje a Oporto',
      month_id: dic.id,
    });
    expect(data.budgets.find((b) => b.category_id === id)).toMatchObject({
      original: 150,
      prevision: 120,
    });

    const renamed = data.categories.find((c) => c.id === id)!;
    await saveMonthCategory(
      repo,
      dic.id,
      { name: 'Viaje a Oporto', grp: 'opcional', budget: 200 },
      [],
      renamed,
    );
    data = await repo.monthData(dic);
    expect(data.budgets.find((b) => b.category_id === id)).toMatchObject({
      original: 200,
      prevision: 200,
    });
  });
});
