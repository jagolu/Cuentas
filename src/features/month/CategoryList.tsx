import type { MonthData } from '../../data/Repo';
import type { Group, Movement } from '../../domain';
import { CategoryRowView } from './CategoryRow';

interface Props {
  data: MonthData;
  /** Movimiento marcado como último revisado en el banco (🚩). */
  checkpointId: string | null;
  monthId: string;
  readOnly: boolean;
  onChanged(): void;
  onAdd(categoryId: string): void;
  onEditMovement(m: Movement): void;
}

const SECTIONS: { grp: Group; title: string }[] = [
  { grp: 'fijo', title: 'Fijos' },
  { grp: 'opcional', title: 'Opcionales' },
];

/** Secciones Fijos y Opcionales con una fila por categoría (spec 03). */
export function CategoryList({
  data,
  checkpointId,
  monthId,
  readOnly,
  onChanged,
  onAdd,
  onEditMovement,
}: Props) {
  const byCategory = new Map<string, Movement[]>();
  for (const m of data.movements) {
    const list = byCategory.get(m.category_id);
    if (list) list.push(m);
    else byCategory.set(m.category_id, [m]);
  }

  return (
    <>
      {SECTIONS.map(({ grp, title }) => {
        const rows = data.summary.rows.filter((r) => r.grp === grp);
        if (rows.length === 0) return null;
        return (
          <section key={grp} aria-labelledby={`sec-${grp}`}>
            <h2 className="section-title" id={`sec-${grp}`}>
              {title}
            </h2>
            <ul className="cat-list">
              {rows.map((row) => (
                <CategoryRowView
                  key={row.id}
                  row={row}
                  movements={byCategory.get(row.id) ?? []}
                  checkpointId={checkpointId}
                  monthId={monthId}
                  readOnly={readOnly}
                  onChanged={onChanged}
                  onAdd={onAdd}
                  onEditMovement={onEditMovement}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
