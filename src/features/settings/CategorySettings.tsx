import { useState } from 'react';
import type { Category, Recurring } from '../../domain';
import { bySortThenName, eur } from '../../domain';
import { CategoryForm } from './CategoryForm';

interface Props {
  categories: Category[];
  recurring: Recurring[];
  onChanged(): void;
}

/** Lista de categorías agrupada en Fijos/Opcionales, con alta y edición. */
export function CategorySettings({ categories, recurring, onChanged }: Props) {
  const [form, setForm] = useState<{ category?: Category } | null>(null);
  const sorted = [...categories].sort(bySortThenName);
  const groups = [
    { label: 'Fijos', items: sorted.filter((c) => c.grp === 'fijo') },
    { label: 'Opcionales', items: sorted.filter((c) => c.grp === 'opcional') },
  ];

  return (
    <>
      {categories.length === 0 && <p className="placeholder">Aún no hay categorías.</p>}
      {groups.map(
        (g) =>
          g.items.length > 0 && (
            <div className="card settings-group" key={g.label}>
              <h3 className="settings-group__title">{g.label}</h3>
              <ul className="mov-list">
                {g.items.map((c) => (
                  <li key={c.id}>
                    <button
                      className={`settings-row${c.active ? '' : ' settings-row--off'}`}
                      type="button"
                      onClick={() => setForm({ category: c })}
                    >
                      <span className="settings-row__name">
                        {c.name}
                        {c.pool && <span className="chip">{c.pool}</span>}
                        {c.external && <span className="chip chip--muted">otra cuenta</span>}
                        {!c.active && <span className="chip chip--muted">inactiva</span>}
                      </span>
                      <span className="mov__amount">{eur(c.budget)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ),
      )}
      <button className="button settings-add" type="button" onClick={() => setForm({})}>
        + Nueva categoría
      </button>

      {form && (
        <CategoryForm
          categories={categories}
          category={form.category}
          recurringCount={recurring.filter((r) => r.category_id === form.category?.id).length}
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
