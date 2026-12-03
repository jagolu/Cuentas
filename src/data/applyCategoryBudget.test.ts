import { describe, expect, it } from 'vitest';
import { applyCategoryBudget } from './applyCategoryBudget';
import { MemoryRepo } from './MemoryRepo';

describe('applyCategoryBudget · presupuesto de Ajustes al mes actual y siguientes', () => {
  it('Cafés de 30 a 45 en dic 2026: nov se queda en 30, dic y ene pasan a 45; feb cerrado no', async () => {
    const repo = new MemoryRepo();
    const cafes = {
      name: 'Cafés',
      grp: 'opcional',
      budget: 30,
      pool: null,
      external: false,
      sort: 1,
      active: true,
    } as const;
    const id = await repo.saveCategory(cafes);
    const nov = await repo.openMonth(202611);
    const dic = await repo.openMonth(202612);
    const ene = await repo.openMonth(202701);
    const feb = await repo.openMonth(202702);
    await repo.saveMonth(feb.id, { closed: true });
    // En diciembre ya había bajado el previsto a mano: el nuevo presupuesto lo sustituye.
    await repo.saveBudget(dic.id, id, { prevision: 10 });

    await repo.saveCategory({ ...cafes, id, budget: 45 });
    expect(await applyCategoryBudget(repo, { id, budget: 45, active: true }, 202612)).toBe(2);

    const budgetOf = async (month: typeof nov) =>
      (await repo.monthData(month)).budgets.find((b) => b.category_id === id);
    expect(await budgetOf(nov)).toMatchObject({ original: 30, prevision: 30 });
    expect(await budgetOf(dic)).toMatchObject({ original: 45, prevision: 45 });
    expect(await budgetOf(ene)).toMatchObject({ original: 45, prevision: 45 });
    expect(await budgetOf(feb)).toMatchObject({ original: 30, prevision: 30 });
  });
});
