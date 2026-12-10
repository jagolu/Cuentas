import { useState } from 'react';
import type { MonthData } from '../../data/Repo';
import type { Category, Group, Movement } from '../../domain';
import { CategoryRowView } from './CategoryRow';
import { MonthCategoryForm } from './MonthCategoryForm';
import type { MovementMarksInfo } from './MovementEntries';

interface Props {
  data: MonthData;
  /** Marcas de los movimientos: 🚩 banco, primer gasto del mes, huchas y superhuchas. */
  marks: MovementMarksInfo;
  monthId: string;
  readOnly: boolean;
  onChanged(): void;
  onAdd(categoryId: string): void;
  onEditMovement(m: Movement): void;
  onPayJar(name: string, movements: Movement[]): void;
}

export const SECTIONS: { grp: Group; title: string }[] = [
  { grp: 'fijo', title: 'Fijos' },
  { grp: 'opcional', title: 'Opcionales' },
];

/** Movimientos del mes por categoría, en su orden. */
export function movementsByCategory(movements: Movement[]): Map<string, Movement[]> {
  const byCategory = new Map<string, Movement[]>();
  for (const m of movements) {
    const list = byCategory.get(m.category_id);
    if (list) list.push(m);
    else byCategory.set(m.category_id, [m]);
  }
  return byCategory;
}

/** Secciones Fijos y Opcionales con una fila por categoría (spec 03). */
export function CategoryList({
  data,
  marks,
  monthId,
  readOnly,
  onChanged,
  onAdd,
  onEditMovement,
  onPayJar,
}: Props) {
  /** Formulario de categoría del mes: `{}` para crear, `{ category }` para editar. */
  const [form, setForm] = useState<{ category?: Category } | null>(null);
  const byCategory = movementsByCategory(data.movements);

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
                  marks={marks}
                  monthId={monthId}
                  readOnly={readOnly}
                  onChanged={onChanged}
                  onAdd={onAdd}
                  onEditMovement={onEditMovement}
                  onEditCategory={(category) => setForm({ category })}
                  onPayJar={onPayJar}
                />
              ))}
            </ul>
          </section>
        );
      })}

      {!readOnly && (
        <button className="button cat-list__new" type="button" onClick={() => setForm({})}>
          + Categoría solo para este mes
        </button>
      )}

      {form && (
        <MonthCategoryForm
          monthId={monthId}
          categories={data.categories}
          category={form.category}
          movementCount={form.category ? (byCategory.get(form.category.id)?.length ?? 0) : 0}
          onClose={() => setForm(null)}
          onDone={() => {
            setForm(null);
            onChanged();
          }}
        />
      )}
    </>
  );
}
