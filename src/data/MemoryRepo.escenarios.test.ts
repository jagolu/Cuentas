// Escenarios de MemoryRepo con números reales (spec 06, caso A: diciembre 2026 con la plantilla → resto 16,89).
import { describe, expect, it } from 'vitest';
import { clearedKey, r2 } from '../domain';
import { MemoryRepo } from './MemoryRepo';
import type { MovementInput } from './Repo';

async function seeded() {
  const repo = new MemoryRepo();
  await repo.seedFromExcel();
  const categories = await repo.listCategories();
  const catId = (name: string) => {
    const c = categories.find((x) => x.name === name);
    if (!c) throw new Error(`Falta la categoría ${name}`);
    return c.id;
  };
  return { repo, catId };
}

const movement = (
  month_id: string,
  category_id: string,
  amount: number,
  extra: Partial<MovementInput> = {},
): MovementInput => ({
  month_id,
  category_id,
  date: '2026-12-10',
  amount,
  concept: 'prueba',
  status: 'cobrado',
  recurring_id: null,
  ...extra,
});

describe('sembrar', () => {
  it('carga ajustes, 14 categorías y 18 recurrentes enlazados a su categoría', async () => {
    const { repo, catId } = await seeded();
    expect(await repo.getSettings()).toEqual({
      base_income: 2393,
      savings_default: 500,
      bank_checkpoint_id: null,
    });

    const categories = await repo.listCategories();
    expect(categories).toHaveLength(14);
    expect(categories[0]!.name).toBe('Común (Caixa)');
    expect(categories.every((c) => c.active)).toBe(true);
    expect(categories.find((c) => c.name === 'Jueguitos')).toMatchObject({
      grp: 'opcional',
      budget: 100,
      pool: 'Javi',
    });
    expect(categories.find((c) => c.name === 'Común Caja Rural')?.external).toBe(true);

    const recurring = await repo.listRecurring();
    expect(recurring).toHaveLength(18);
    const gato = recurring.filter((r) => r.category_id === catId('Gato')).map((r) => r.concept);
    expect(gato).toEqual([
      'Churus',
      'Pipeta mensual',
      'Hucha vacuna Quasi',
      'Hucha vacuna Termi',
      'Hucha pipeta trimestral',
      'Hucha pienso',
    ]);
    expect(recurring.find((r) => r.concept === 'Hucha pienso')).toMatchObject({
      amount: 36,
      installments: 2,
      start_ym: 202612,
    });
  });
});

describe('abrir mes', () => {
  it('diciembre 2026 con la plantilla da los números del Excel (caso A)', async () => {
    const { repo, catId } = await seeded();
    const dic = await repo.openMonth(202612);
    const { summary, movements, budgets } = await repo.monthData(dic);

    expect(summary.expected.fijos).toBe(1428.61);
    expect(summary.expected.opcionales).toBe(447.5);
    expect(summary.real.resto).toBe(16.89);
    expect(summary.toMainAccount).toBe(1535);
    expect(summary.rows.find((r) => r.id === catId('Gato'))?.remaining).toBe(5.76);

    expect(budgets).toHaveLength(14);
    expect(movements.map((m) => m.concept)).toContain('Hucha pienso (1/2)');
    expect(movements.every((m) => m.date === '2026-12-01' && m.recurring_id)).toBe(true);
  });

  it('la vista previa de enero arrastra el resto de diciembre y no guarda nada', async () => {
    const { repo } = await seeded();
    const dic = await repo.openMonth(202612);

    const preview = await repo.previewNewMonth(202701);
    expect(preview.prev?.id).toBe(dic.id);
    expect(preview.plan.month.carry_over).toBe(16.89);
    expect(preview.plan.movements.map((m) => m.concept)).toContain('Hucha pienso (2/2)');
    expect(await repo.getMonth(202701)).toBeNull();
  });

  it('enero 2027 arrastra +16,89 de diciembre', async () => {
    const { repo } = await seeded();
    await repo.openMonth(202612);
    const ene = await repo.openMonth(202701);
    expect(ene.carry_over).toBe(16.89);
    // El arrastre suma al resto: 16,89 de la plantilla + 16,89 de diciembre.
    expect((await repo.monthData(ene)).summary.real.resto).toBe(33.78);
  });

  it('si en diciembre me paso 20 € en Comer fuera, enero arrastra −3,11', async () => {
    const { repo, catId } = await seeded();
    const dic = await repo.openMonth(202612);
    await repo.saveMovement(movement(dic.id, catId('Comer fuera / basura'), 120));
    expect((await repo.monthData(dic)).summary.real.resto).toBe(-3.11);

    const ene = await repo.openMonth(202701);
    expect(ene.carry_over).toBe(-3.11);
  });

  it('un gasto dentro del presupuesto no cambia el arrastre', async () => {
    const { repo, catId } = await seeded();
    const dic = await repo.openMonth(202612);
    await repo.saveMovement(movement(dic.id, catId('Cafés'), 12.5));
    expect((await repo.openMonth(202701)).carry_over).toBe(16.89);
  });

  it('el arrastre sale del mes existente más reciente aunque haya huecos', async () => {
    const { repo, catId } = await seeded();
    const oct = await repo.openMonth(202610);
    await repo.saveMovement(movement(oct.id, catId('Cafés'), 40, { date: '2026-10-05' })); // −10
    const dic = await repo.openMonth(202612); // no hay noviembre: arrastra octubre
    expect(dic.carry_over).toBe(6.89);

    const nov = await repo.openMonth(202611); // se abre después, pero arrastra octubre
    expect(nov.carry_over).toBe(6.89);
    expect((await repo.listMonths()).map((m) => m.ym)).toEqual([202612, 202611, 202610]);
  });

  it('sin mes anterior el arrastre es 0 y se puede corregir al abrir', async () => {
    const { repo } = await seeded();
    expect((await repo.previewNewMonth(202612)).prev).toBeNull();
    const dic = await repo.openMonth(202612, { savings: 300, carry_over: 134.384 });
    expect(dic).toMatchObject({ base_income: 2393, savings: 300, carry_over: 134.38 });
  });

  it('los recurrentes inactivos y los de categorías inactivas no se abren', async () => {
    const { repo, catId } = await seeded();
    const [netflix] = (await repo.listRecurring()).filter((r) => r.concept === 'Netflix');
    await repo.saveRecurring({ ...netflix!, active: false });
    const gato = (await repo.listCategories()).find((c) => c.id === catId('Gato'))!;
    await repo.saveCategory({ ...gato, active: false });

    const dic = await repo.openMonth(202612);
    const { movements, budgets, categories } = await repo.monthData(dic);
    expect(movements).toHaveLength(18 - 1 - 6);
    expect(movements.map((m) => m.concept)).not.toContain('Netflix');
    expect(budgets.some((b) => b.category_id === gato.id)).toBe(false);
    expect(categories.some((c) => c.id === gato.id)).toBe(false);
  });
});

describe('editar presupuesto', () => {
  it('subir la previsión de Cafés de 30 a 50 baja el resto 20 € y no toca el esperado', async () => {
    const { repo, catId } = await seeded();
    const dic = await repo.openMonth(202612);
    await repo.saveBudget(dic.id, catId('Cafés'), { prevision: 50 });

    const { summary, budgets } = await repo.monthData(dic);
    expect(budgets.find((b) => b.category_id === catId('Cafés'))).toMatchObject({
      original: 30,
      prevision: 50,
    });
    expect(summary.real.resto).toBe(-3.11);
    expect(summary.expected.opcionales).toBe(447.5);
    expect(summary.rows.find((r) => r.id === catId('Cafés'))?.remaining).toBe(50);
  });

  it('cambiar el original mueve el esperado', async () => {
    const { repo, catId } = await seeded();
    const dic = await repo.openMonth(202612);
    await repo.saveBudget(dic.id, catId('Cafés'), { original: 40.004 });
    const { summary } = await repo.monthData(dic);
    expect(summary.expected.opcionales).toBe(457.5);
    expect(summary.real.resto).toBe(16.89); // la previsión sigue en 30
  });

  it('una categoría creada a mitad de mes cuenta como 0/0 y la fila se crea al editarla', async () => {
    const { repo } = await seeded();
    const dic = await repo.openMonth(202612);
    const regalos = await repo.saveCategory({
      name: 'Regalos',
      grp: 'opcional',
      budget: 60,
      pool: null,
      external: false,
      sort: 20,
      active: true,
    });

    let data = await repo.monthData(dic);
    expect(data.budgets.some((b) => b.category_id === regalos)).toBe(false);
    expect(data.summary.rows.find((r) => r.id === regalos)).toMatchObject({
      original: 0,
      prevision: 0,
      total: 0,
    });

    await repo.saveBudget(dic.id, regalos, { prevision: 25 });
    data = await repo.monthData(dic);
    expect(data.budgets.find((b) => b.category_id === regalos)).toEqual({
      month_id: dic.id,
      category_id: regalos,
      original: 0,
      prevision: 25,
    });
    expect(data.summary.real.resto).toBe(-8.11);
  });

  it('una categoría inactiva sigue viéndose en los meses donde tiene presupuesto', async () => {
    const { repo, catId } = await seeded();
    const dic = await repo.openMonth(202612);
    const cafes = (await repo.listCategories()).find((c) => c.id === catId('Cafés'))!;
    await repo.saveCategory({ ...cafes, active: false });

    expect((await repo.monthData(dic)).categories.map((c) => c.id)).toContain(cafes.id);
    const ene = await repo.openMonth(202701);
    expect((await repo.monthData(ene)).categories.map((c) => c.id)).not.toContain(cafes.id);
  });
});

describe('borrar mes', () => {
  it('borra en cascada sus presupuestos y movimientos sin tocar los otros meses', async () => {
    const { repo, catId } = await seeded();
    const dic = await repo.openMonth(202612);
    const ene = await repo.openMonth(202701);
    await repo.saveMovement(movement(dic.id, catId('Cafés'), 5));

    await repo.deleteMonth(dic.id);

    expect(await repo.getMonth(202612)).toBeNull();
    const backup = await repo.exportAll();
    expect(backup.months.map((m) => m.ym)).toEqual([202701]);
    expect(backup.month_budgets.every((b) => b.month_id === ene.id)).toBe(true);
    expect(backup.month_budgets).toHaveLength(14);
    expect(backup.movements.every((m) => m.month_id === ene.id)).toBe(true);
    expect(backup.movements).toHaveLength(18);
    // Las categorías y los recurrentes no se tocan.
    expect(backup.categories).toHaveLength(14);
    expect(backup.recurring).toHaveLength(18);
  });

  it('después se puede volver a abrir, con el arrastre recalculado', async () => {
    const { repo, catId } = await seeded();
    const nov = await repo.openMonth(202611);
    await repo.saveMovement(movement(nov.id, catId('Cafés'), 50, { date: '2026-11-03' })); // −20
    const dic = await repo.openMonth(202612);
    expect(dic.carry_over).toBe(-3.11);

    await repo.deleteMonth(nov.id);
    await repo.deleteMonth(dic.id);
    expect((await repo.openMonth(202612)).carry_over).toBe(0);
  });

  it('los previstos del mes borrado desaparecen de la lista de pendientes', async () => {
    const { repo } = await seeded();
    const dic = await repo.openMonth(202612);
    await repo.openMonth(202701);
    expect(await repo.listPending()).toHaveLength(36);

    await repo.deleteMonth(dic.id);
    const pending = await repo.listPending();
    expect(pending).toHaveLength(18);
    expect(pending.every((m) => m.month_id !== dic.id)).toBe(true);
  });
});

describe('marcador del banco', () => {
  it('pasa a null al borrar el movimiento marcado', async () => {
    const { repo, catId } = await seeded();
    const dic = await repo.openMonth(202612);
    const id = await repo.saveMovement(movement(dic.id, catId('Inútiles'), 49.99));
    const otro = await repo.saveMovement(movement(dic.id, catId('Cafés'), 2));

    await repo.setCheckpoint(id);
    expect((await repo.getSettings()).bank_checkpoint_id).toBe(id);

    await repo.deleteMovement(otro); // borrar otro no lo toca
    expect((await repo.getSettings()).bank_checkpoint_id).toBe(id);

    await repo.deleteMovement(id);
    expect((await repo.getSettings()).bank_checkpoint_id).toBeNull();
  });

  it('pasa a null al borrar el mes que contiene el movimiento marcado', async () => {
    const { repo, catId } = await seeded();
    const dic = await repo.openMonth(202612);
    const ene = await repo.openMonth(202701);
    const enDic = await repo.saveMovement(movement(dic.id, catId('Cafés'), 2));
    const enEne = await repo.saveMovement(
      movement(ene.id, catId('Cafés'), 3, { date: '2027-01-04' }),
    );

    await repo.setCheckpoint(enDic);
    await repo.deleteMonth(ene.id); // el marcador está en diciembre: se queda
    expect((await repo.getSettings()).bank_checkpoint_id).toBe(enDic);
    expect(enEne).not.toBe(enDic);

    await repo.deleteMonth(dic.id);
    expect((await repo.getSettings()).bank_checkpoint_id).toBeNull();
  });

  it('getMovement devuelve el movimiento o null', async () => {
    const { repo, catId } = await seeded();
    const dic = await repo.openMonth(202612);
    const id = await repo.saveMovement(
      movement(dic.id, catId('Inútiles'), 49.99, { concept: 'amazon ana 2' }),
    );
    expect(await repo.getMovement(id)).toMatchObject({
      id,
      month_id: dic.id,
      amount: 49.99,
      concept: 'amazon ana 2',
    });
    expect(await repo.getMovement('no-existe')).toBeNull();
  });

  it('listCleared: solo cobrados, el más reciente primero, con límite y desde el marcador', async () => {
    const { repo, catId } = await seeded();
    const dic = await repo.openMonth(202612); // 18 previstos: no cuentan
    const ene = await repo.openMonth(202701);
    const a = await repo.saveMovement(movement(dic.id, catId('Cafés'), 2, { concept: 'a' }));
    const b = await repo.saveMovement(movement(dic.id, catId('Comida'), 60, { concept: 'b' }));
    const c = await repo.saveMovement(
      movement(ene.id, catId('Cafés'), 3, { concept: 'c', date: '2027-01-02' }),
    );
    // Pasar un previsto a cobrado no cambia su created_at (es anterior a todos), pero cuenta
    // como cobrado ahora: es el último.
    const netflix = (await repo.listPending()).find((m) => m.concept === 'Netflix')!;
    await repo.saveMovement({ ...netflix, status: 'cobrado' });

    const all = await repo.listCleared();
    expect(all.map((m) => m.id)).toEqual([netflix.id, c, b, a]);
    expect((await repo.listCleared({ limit: 2 })).map((m) => m.id)).toEqual([netflix.id, c]);

    const marcador = (await repo.getMovement(a))!;
    const despues = await repo.listCleared({ after: clearedKey(marcador) });
    expect(despues.map((m) => m.id)).toEqual([netflix.id, c, b]);
  });

  it('marcador en un previsto cobrado tarde: solo sale lo cobrado después de él', async () => {
    const { repo, catId } = await seeded();
    const dic = await repo.openMonth(202612); // los previstos se crean el día 1
    const antes1 = await repo.saveMovement(movement(dic.id, catId('Cafés'), 1.89));
    const antes2 = await repo.saveMovement(movement(dic.id, catId('Cafés'), 0.6));
    // El día 10 se cobra un previsto del día 1 y se marca como último revisado.
    const netflix = (await repo.listPending()).find((m) => m.concept === 'Netflix')!;
    await repo.saveMovement({ ...netflix, status: 'cobrado', date: '2026-12-10' });
    const marcador = (await repo.getMovement(netflix.id))!;
    expect(marcador.created_at < (await repo.getMovement(antes1))!.created_at).toBe(true);
    expect(marcador.cleared_at! > (await repo.getMovement(antes2))!.cleared_at!).toBe(true);
    // Después: uno apuntado ya cobrado y otro previsto que se cobra.
    const nuevo = await repo.saveMovement(movement(dic.id, catId('Cafés'), 1.2));
    const spotify = (await repo.listPending()).find((m) => m.concept !== 'Netflix')!;
    await repo.saveMovement({ ...spotify, status: 'cobrado' });

    const despues = await repo.listCleared({ after: clearedKey(marcador) });
    expect(despues.map((m) => m.id)).toEqual([spotify.id, nuevo]);
    expect(despues.map((m) => m.id)).not.toContain(antes1);
    expect(despues.map((m) => m.id)).not.toContain(antes2);
  });

  it('cleared_at: se conserva al editar un cobrado y se pierde si vuelve a previsto', async () => {
    const { repo, catId } = await seeded();
    const dic = await repo.openMonth(202612);
    expect((await repo.listPending()).every((m) => m.cleared_at === null)).toBe(true);
    const id = await repo.saveMovement(movement(dic.id, catId('Cafés'), 2));
    const creado = (await repo.getMovement(id))!;
    expect(creado.cleared_at).toBe(creado.created_at);
    await repo.saveMovement({ ...creado, amount: 3 });
    expect((await repo.getMovement(id))!.cleared_at).toBe(creado.created_at);
    await repo.saveMovement({ ...creado, status: 'previsto' });
    expect((await repo.getMovement(id))!.cleared_at).toBeNull();
    await repo.saveMovement({ ...creado, status: 'cobrado' });
    expect((await repo.getMovement(id))!.cleared_at! > creado.created_at).toBe(true);
  });

  it('no se puede marcar un movimiento que no existe', async () => {
    const { repo } = await seeded();
    await expect(repo.setCheckpoint('no-existe')).rejects.toThrow('No existe el movimiento');
    expect((await repo.getSettings()).bank_checkpoint_id).toBeNull();
  });

  it('los internos (punto azul) no salen en el banco ni como pendientes ni como cobrados', async () => {
    const { repo, catId } = await seeded();
    const dic = await repo.openMonth(202612);
    const cobrado = await repo.saveMovement(movement(dic.id, catId('Cafés'), 2));
    // Ajuste: ingreso ficticio de −10 € en Ajustes y el gasto de 10 € en otro sitio.
    const ajuste = await repo.saveMovement(
      movement(dic.id, catId('Ajustes'), -10, { status: 'interno' }),
    );
    expect((await repo.listCleared()).map((m) => m.id)).toEqual([cobrado]);
    expect((await repo.listPending()).some((m) => m.id === ajuste)).toBe(false);
    const data = await repo.monthData(dic);
    expect(data.summary.rows.find((r) => r.id === catId('Ajustes'))!.total).toBe(-10);
  });
});

describe('primer gasto del mes (amarillo)', () => {
  it('se marca uno por mes y pasa a null al borrar ese movimiento', async () => {
    const { repo, catId } = await seeded();
    const dic = await repo.openMonth(202612);
    const ene = await repo.openMonth(202701);
    const primero = await repo.saveMovement(movement(dic.id, catId('Cafés'), 2));
    const enEne = await repo.saveMovement(
      movement(ene.id, catId('Cafés'), 3, { date: '2027-01-04' }),
    );

    await repo.saveMonth(dic.id, { first_movement_id: primero });
    await repo.saveMonth(ene.id, { first_movement_id: enEne });
    expect((await repo.getMonth(202612))!.first_movement_id).toBe(primero);
    expect((await repo.getMonth(202701))!.first_movement_id).toBe(enEne);

    await repo.deleteMovement(primero);
    expect((await repo.getMonth(202612))!.first_movement_id).toBeNull();
    expect((await repo.getMonth(202701))!.first_movement_id).toBe(enEne);

    await repo.saveMonth(ene.id, { first_movement_id: null });
    expect((await repo.getMonth(202701))!.first_movement_id).toBeNull();
    await expect(repo.saveMonth(ene.id, { first_movement_id: 'no-existe' })).rejects.toThrow(
      'No existe el movimiento',
    );
  });
});

describe('recurrentes que nacen cobrados o internos', () => {
  it('al abrir el mes cada hucha nace con su estado y solo los previstos quedan pendientes', async () => {
    const { repo } = await seeded();
    const recs = await repo.listRecurring();
    const quasi = recs.find((r) => r.concept === 'Hucha vacuna Quasi')!;
    const pienso = recs.find((r) => r.concept === 'Hucha pienso')!;
    await repo.saveRecurring({ ...quasi, initial_status: 'interno', jar_group: ' Mascotas ' });
    await repo.saveRecurring({ ...pienso, initial_status: 'cobrado', jar_group: 'Mascotas' });

    const dic = await repo.openMonth(202612);
    const { movements, summary } = await repo.monthData(dic);
    const estado = (concept: string) => movements.find((m) => m.concept === concept)?.status;
    expect(estado('Hucha vacuna Quasi (12/12)')).toBe('interno');
    expect(estado('Hucha pienso (1/2)')).toBe('cobrado');
    expect(estado('Hucha vacuna Termi (3/12)')).toBe('previsto');
    expect((await repo.listRecurring()).find((r) => r.id === quasi.id)!.jar_group).toBe('Mascotas');
    // El resto del mes no cambia (caso A: 16,89 €); solo baja lo pendiente: 4,50 + 36 = 40,50 €.
    expect(summary.real.resto).toBe(16.89);
    const normal = await seeded();
    const base = await normal.repo.monthData(await normal.repo.openMonth(202612));
    expect(r2(base.summary.pendingTotal - summary.pendingTotal)).toBe(40.5);
  });
});

describe('conceptos para autocompletar', () => {
  it('sin repetidos, el más reciente primero, de todos los meses', async () => {
    const { repo, catId } = await seeded();
    expect(await repo.listConcepts()).toEqual([]);
    const dic = await repo.openMonth(202612);
    const ene = await repo.openMonth(202701);
    await repo.saveMovement(movement(dic.id, catId('Comida'), 60, { concept: 'Mercadona' }));
    await repo.saveMovement(
      movement(ene.id, catId('Cafés'), 2, { concept: 'mercadona ', date: '2027-01-02' }),
    );

    const concepts = await repo.listConcepts();
    expect(concepts[0]).toBe('mercadona');
    expect(concepts.filter((c) => c.toLowerCase() === 'mercadona')).toHaveLength(1);
    expect(concepts).toContain('Netflix');
    expect(concepts).toContain('Hucha pienso (1/2)');
    expect(concepts).toContain('Hucha pienso (2/2)');
    expect(new Set(concepts).size).toBe(concepts.length);
  });
});

describe('borrar categorías y recurrentes', () => {
  it('no deja borrar una categoría con movimientos; sin movimientos borra sus recurrentes', async () => {
    const { repo, catId } = await seeded();
    const dic = await repo.openMonth(202612);

    await expect(repo.deleteCategory(catId('Gato'))).rejects.toThrow('desactívala');

    await repo.deleteMonth(dic.id);
    await repo.deleteCategory(catId('Gato'));
    expect(await repo.listCategories()).toHaveLength(13);
    expect(await repo.listRecurring()).toHaveLength(12);
  });

  it('borrar un recurrente deja sus movimientos sin recurring_id', async () => {
    const { repo } = await seeded();
    const dic = await repo.openMonth(202612);
    const netflix = (await repo.listRecurring()).find((r) => r.concept === 'Netflix')!;

    await repo.deleteRecurring(netflix.id);
    const mov = (await repo.monthData(dic)).movements.find((m) => m.concept === 'Netflix');
    expect(mov?.recurring_id).toBeNull();
  });
});
