// «Validar» de la pantalla Mes: repasar los pagos del mes contra el extracto del banco. Cada pago
// validado deja de salir en la lista. No se guarda en ningún sitio: cada vez que se abre «Validar»
// se empieza de cero, con todos los pagos del mes. No cambia ningún cálculo.
import { sumBy } from './money';
import { jarGroupOf, jarGroupStatus } from './movementMarks';
import type { RecurringById } from './movementMarks';
import type { Category, Movement, MovementStatus } from './types';

type Validatable = Pick<
  Movement,
  'id' | 'category_id' | 'date' | 'created_at' | 'status' | 'amount' | 'concept' | 'recurring_id'
>;

export type ValidationItem<M extends Validatable = Movement> =
  | {
      kind: 'movement';
      /** Clave para validar y deshacer: el id del movimiento. */
      key: string;
      movement: M;
      /** Nombre de su categoría (no el grupo de pagos). */
      categoryName: string;
    }
  | {
      /** Superhucha: un único pago con todas sus huchas del mes (una sola transferencia). */
      kind: 'jar';
      /** Clave para validar y deshacer: `jar:` + el alias en minúsculas. */
      key: string;
      /** Alias de la superhucha. */
      name: string;
      movements: M[];
      total: number;
      status: MovementStatus;
      /** La fecha más reciente de sus huchas (la del pago). */
      date: string;
      /** Categorías de sus huchas, sin repetir, separadas por comas. */
      categoryName: string;
    };

/** Clave de una superhucha en «Validar». */
export function jarValidationKey(name: string): string {
  return `jar:${name.toLocaleLowerCase('es')}`;
}

/**
 * Pagos del mes que faltan por validar en esta ronda (`validatedKeys`: las claves de los ya
 * validados desde que se abrió «Validar»), del más antiguo al más reciente: por fecha y, el mismo
 * día, por orden de alta (`created_at`). Los previstos van al final (aún no están en el banco),
 * con el mismo orden entre ellos. Cada uno con el nombre de su categoría.
 *
 * Las huchas de una misma superhucha salen como **un único pago** con su alias y la suma (como en
 * el Mes y en Banco), aunque sean de categorías distintas. Los grupos de pagos (azul) no se juntan.
 */
export function validationList<M extends Validatable>(
  movements: readonly M[],
  categories: readonly Pick<Category, 'id' | 'name'>[],
  recurring: RecurringById,
  validatedKeys: ReadonlySet<string> = new Set(),
): ValidationItem<M>[] {
  const names = new Map(categories.map((c) => [c.id, c.name]));
  const loose: ValidationItem<M>[] = [];
  const jars = new Map<string, { name: string; movements: M[] }>();
  for (const m of movements) {
    const name = jarGroupOf(m, recurring);
    if (name === null) {
      loose.push({
        kind: 'movement',
        key: m.id,
        movement: m,
        categoryName: names.get(m.category_id) ?? '',
      });
      continue;
    }
    const key = jarValidationKey(name);
    const jar = jars.get(key);
    if (jar) jar.movements.push(m);
    else jars.set(key, { name, movements: [m] });
  }
  const jarItems: ValidationItem<M>[] = [...jars].map(([key, { name, movements: ms }]) => ({
    kind: 'jar',
    key,
    name,
    movements: ms,
    total: sumBy(ms, (m) => m.amount),
    status: jarGroupStatus(ms),
    date: ms.reduce((max, m) => (m.date > max ? m.date : max), ''),
    categoryName: [...new Set(ms.map((m) => names.get(m.category_id) ?? ''))]
      .filter(Boolean)
      .join(', '),
  }));

  return [...loose, ...jarItems]
    .filter((i) => !validatedKeys.has(i.key))
    .map((item) => ({ item, ...sortFields(item) }))
    .sort(
      (a, b) =>
        Number(a.status === 'previsto') - Number(b.status === 'previsto') ||
        a.date.localeCompare(b.date) ||
        a.createdAt.localeCompare(b.createdAt) ||
        a.item.key.localeCompare(b.item.key),
    )
    .map(({ item }) => item);
}

function sortFields(item: ValidationItem<Validatable>): {
  status: MovementStatus;
  date: string;
  createdAt: string;
} {
  if (item.kind === 'movement') {
    const m = item.movement;
    return { status: m.status, date: m.date, createdAt: m.created_at };
  }
  const createdAt = item.movements.reduce(
    (min, m) => (min === '' || m.created_at < min ? m.created_at : min),
    '',
  );
  return { status: item.status, date: item.date, createdAt };
}

/** Concepto e importe de un elemento de «Validar», para el aviso del último validado. */
export function validationItemLabel(item: ValidationItem<Validatable>): {
  concept: string;
  amount: number;
} {
  return item.kind === 'movement'
    ? { concept: item.movement.concept, amount: item.movement.amount }
    : { concept: item.name, amount: item.total };
}

/** «Quedan 3 por validar» · «Todo validado». */
export function validationCountText(pending: number): string {
  if (pending === 0) return 'Todo validado';
  return pending === 1 ? 'Queda 1 por validar' : `Quedan ${pending} por validar`;
}
