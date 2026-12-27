import type { CSSProperties } from 'react';
import { useState } from 'react';
import { Modal } from '../../components/Modal';
import type { MonthData } from '../../data/Repo';
import type { Category, CategoryRow, Group, Movement } from '../../domain';
import { categoryBar, categoryNote, eur, eurSigned } from '../../domain';
import { CategoryDetail } from './CategoryDetail';
import { movementsByCategory, SECTIONS } from './CategoryList';
import { MonthCategoryForm } from './MonthCategoryForm';
import { hasFocus, MovementEntries } from './MovementEntries';
import { PayGroupForm } from './PayGroupForm';
import type { MovementMarksInfo } from './MovementEntries';

interface Props {
  data: MonthData;
  marks: MovementMarksInfo;
  monthId: string;
  readOnly: boolean;
  onChanged(): void;
  onAdd(categoryId: string): void;
  onEditMovement(m: Movement): void;
  onPayJar(name: string, movements: Movement[]): void;
}

interface CardProps {
  row: CategoryRow<Category>;
  movements: Movement[];
  marks: MovementMarksInfo;
  readOnly: boolean;
  onOpen(): void;
  onAdd(categoryId: string): void;
  onEditMovement(m: Movement): void;
  onPayJar(name: string, movements: Movement[]): void;
  /** "Editar" en la línea de un grupo de pagos. */
  onEditGroup(name: string, movements: Movement[]): void;
}

/** Pie de la tarjeta: previsto, estado (quedan / EXTRA / lo cubre la bolsa) y TOTAL. */
function CardFoot({ row }: { row: CategoryRow<Category> }) {
  const note = categoryNote(row);
  return (
    <dl className="sheet-card__foot">
      <div>
        <dt>Previsto</dt>
        <dd>{eur(row.prevision)}</dd>
      </div>
      {note.kind === 'extra' && (
        <div className="sheet-card__extra">
          <dt>EXTRA</dt>
          <dd>{eurSigned(note.extra)}</dd>
        </div>
      )}
      {note.kind === 'covered' && (
        // En rojo aunque lo cubra la bolsa, como en el móvil.
        <div className="sheet-card__extra">
          <dt>Se pasa (lo cubre la bolsa)</dt>
          <dd>{eur(note.covered)}</dd>
        </div>
      )}
      {note.kind === 'normal' && note.remaining > 0 && (
        <div className="sheet-card__remaining">
          <dt>Quedan</dt>
          <dd>{eur(note.remaining)}</dd>
        </div>
      )}
      <div className="sheet-card__total">
        <dt>TOTAL</dt>
        <dd>{eur(row.total)}</dd>
      </div>
    </dl>
  );
}

/** Tarjeta de una categoría con todos sus pagos a la vista (vista PC). */
function CategoryCard({
  row,
  movements,
  marks,
  readOnly,
  onOpen,
  onAdd,
  onEditMovement,
  onPayJar,
  onEditGroup,
}: CardProps) {
  const bar = categoryBar(row);
  const chips = [
    !row.active && 'inactiva',
    row.pool,
    row.month_id != null && 'solo este mes',
  ].filter((c): c is string => typeof c === 'string' && c !== '');
  return (
    <article
      className={`card sheet-card${hasFocus(movements, marks) ? ' sheet-card--focus' : ''}`}
      aria-label={row.name}
    >
      <header className="sheet-card__head">
        <button
          className="sheet-card__name"
          type="button"
          onClick={onOpen}
          title="Ver el detalle de la categoría"
        >
          {row.name}
        </button>
        {!readOnly && (
          <button
            className="sheet-card__add"
            type="button"
            aria-label={`Añadir un pago en ${row.name}`}
            onClick={() => onAdd(row.id)}
          >
            +
          </button>
        )}
      </header>
      {chips.length > 0 && (
        <p className="sheet-card__chips">
          {chips.map((c) => (
            <span key={c} className="chip">
              {c}
            </span>
          ))}
        </p>
      )}
      <span className={`bar bar--${bar.tone}`} aria-hidden="true">
        <span className="bar__spent" style={{ width: `${bar.spent * 100}%` }} />
        <span className="bar__remaining" style={{ width: `${bar.remaining * 100}%` }} />
      </span>
      {movements.length === 0 ? (
        <p className="sheet-card__empty">Sin pagos todavía</p>
      ) : (
        <MovementEntries
          movements={movements}
          marks={marks}
          onEdit={onEditMovement}
          onPayJar={readOnly ? undefined : onPayJar}
          onEditGroup={readOnly ? undefined : onEditGroup}
          sheet
        />
      )}
      <CardFoot row={row} />
    </article>
  );
}

/**
 * Categorías del Mes en pantallas anchas (spec 03 § Mes en pantallas anchas): una fila con todas
 * las fijas y otra con todas las opcionales, alineadas en columnas. Si no caben, la zona se
 * desplaza en horizontal.
 */
export function CategorySheet({
  data,
  marks,
  monthId,
  readOnly,
  onChanged,
  onAdd,
  onEditMovement,
  onPayJar,
}: Props) {
  /** Categoría cuyo detalle está abierto en el modal. */
  const [detailId, setDetailId] = useState<string | null>(null);
  /** Formulario de categoría del mes: `{ grp }` para crear, `{ category }` para editar. */
  const [form, setForm] = useState<{ category?: Category; grp?: Group } | null>(null);
  /** Grupo de pagos que se está editando desde su línea en una tarjeta. */
  const [groupEdit, setGroupEdit] = useState<{
    categoryId: string;
    name: string;
    movements: Movement[];
  } | null>(null);
  const byCategory = movementsByCategory(data.movements);
  const sections = SECTIONS.map((s) => ({
    ...s,
    rows: data.summary.rows.filter((r) => r.grp === s.grp),
  }));
  const columns = Math.max(...sections.map((s) => s.rows.length), 1);
  const detailRow = detailId ? data.summary.rows.find((r) => r.id === detailId) : undefined;

  return (
    <>
      <div className="sheet" style={{ '--sheet-cols': columns } as CSSProperties}>
        {sections.map(({ grp, title, rows }) => {
          if (rows.length === 0 && readOnly) return null;
          const real = grp === 'fijo' ? data.summary.real.fijos : data.summary.real.opcionales;
          const expected =
            grp === 'fijo' ? data.summary.expected.fijos : data.summary.expected.opcionales;
          return (
            <section key={grp} className="sheet__section" aria-labelledby={`sheet-${grp}`}>
              <div className="sheet__head">
                <h2 className="sheet__title" id={`sheet-${grp}`}>
                  {title}{' '}
                  <span className="sheet__title-sub">
                    {eur(real)} de {eur(expected)}
                  </span>
                </h2>
                {!readOnly && (
                  <button
                    className="button sheet__new"
                    type="button"
                    onClick={() => setForm({ grp })}
                  >
                    + Categoría solo para este mes
                  </button>
                )}
              </div>
              <div className="sheet__row">
                {rows.map((row) => (
                  <CategoryCard
                    key={row.id}
                    row={row}
                    movements={byCategory.get(row.id) ?? []}
                    marks={marks}
                    readOnly={readOnly}
                    onOpen={() => setDetailId(row.id)}
                    onAdd={onAdd}
                    onEditMovement={onEditMovement}
                    onPayJar={onPayJar}
                    onEditGroup={(name, members) =>
                      setGroupEdit({ categoryId: row.id, name, movements: members })
                    }
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {detailRow && (
        <Modal title={detailRow.name} onClose={() => setDetailId(null)}>
          <div className="sheet-detail">
            <CategoryDetail
              row={detailRow}
              movements={byCategory.get(detailRow.id) ?? []}
              marks={marks}
              monthId={monthId}
              readOnly={readOnly}
              onChanged={onChanged}
              onAdd={onAdd}
              onEditMovement={onEditMovement}
              onEditCategory={(category) => setForm({ category })}
              onPayJar={onPayJar}
            />
          </div>
        </Modal>
      )}

      {groupEdit && (
        <PayGroupForm
          movements={byCategory.get(groupEdit.categoryId) ?? []}
          recurring={marks.recurring}
          group={{ name: groupEdit.name, movements: groupEdit.movements }}
          onClose={() => setGroupEdit(null)}
          onSaved={() => {
            setGroupEdit(null);
            onChanged();
          }}
        />
      )}

      {form && (
        <MonthCategoryForm
          monthId={monthId}
          categories={data.categories}
          category={form.category}
          defaultGroup={form.grp}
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
