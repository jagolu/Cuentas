import { useId, useState } from 'react';
import type { Category, CategoryRow, Movement } from '../../domain';
import {
  categoryBar,
  categoryNote,
  eur,
  groupMonthMovements,
  payGroupCandidates,
} from '../../domain';
import { BudgetEditor } from './BudgetEditor';
import { useExpandable } from './expandAll';
import { MovementEntries } from './MovementEntries';
import type { MovementMarksInfo } from './MovementEntries';
import { MovementReorder } from './MovementReorder';
import { PayGroupForm } from './PayGroupForm';

interface Props {
  row: CategoryRow<Category>;
  movements: Movement[];
  marks: MovementMarksInfo;
  monthId: string;
  /** Mes cerrado: el detalle es de solo lectura. */
  readOnly: boolean;
  /** Algo del mes ha cambiado: hay que recargar. */
  onChanged(): void;
  /** "+ Añadir aquí": nuevo movimiento con esta categoría. */
  onAdd(categoryId: string): void;
  onEditMovement(m: Movement): void;
  /** Editar o borrar una categoría solo de este mes. */
  onEditCategory(c: Category): void;
  /** Pagar una superhucha entera desde su raíz. */
  onPayJar(name: string, movements: Movement[]): void;
}

/** `movements` en el orden de `ids`; los que no estén, al final. */
function byIds(movements: Movement[], ids: string[]): Movement[] {
  const pos = new Map(ids.map((id, i) => [id, i]));
  return movements
    .slice()
    .sort((a, b) => (pos.get(a.id) ?? ids.length) - (pos.get(b.id) ?? ids.length));
}

/** Fila de categoría: nombre, chip de bolsa, total, barra y texto; al tocarla se despliega. */
export function CategoryRowView({
  row,
  movements,
  marks,
  monthId,
  readOnly,
  onChanged,
  onAdd,
  onEditMovement,
  onEditCategory,
  onPayJar,
}: Props) {
  const [open, setOpen] = useExpandable();
  const [reordering, setReordering] = useState(false);
  /**
   * Orden recién guardado, para no ver el antiguo mientras se recarga el mes. Solo vale para la
   * lista `movements` con la que se guardó: al llegar la recargada se descarta.
   */
  const [saved, setSaved] = useState<{ for: Movement[]; ids: string[] } | null>(null);
  const detailId = useId();
  const shown = saved?.for === movements ? byIds(movements, saved.ids) : movements;
  /** Formulario de grupo de pagos abierto: `group` null para agrupar pagos sueltos. */
  const [grouping, setGrouping] = useState<{
    group: { name: string; movements: Movement[] } | null;
  } | null>(null);
  const canReorder = !readOnly && groupMonthMovements(movements, marks.recurring).length > 1;
  const canGroup = !readOnly && payGroupCandidates(movements, marks.recurring).length > 1;
  const bar = categoryBar(row);
  const note = categoryNote(row);
  const onlyThisMonth = row.month_id != null;

  return (
    <li className={`cat${open ? ' cat--open' : ''}`}>
      <button
        className="cat__head"
        type="button"
        aria-expanded={open}
        aria-controls={detailId}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="cat__top">
          <span className="cat__name">
            {row.name}
            {!row.active && <span className="chip chip--muted">inactiva</span>}
            {row.pool && <span className="chip">{row.pool}</span>}
            {onlyThisMonth && <span className="chip chip--muted">solo este mes</span>}
          </span>
          <span className="cat__total">{eur(row.total)}</span>
        </span>
        <span className={`bar bar--${bar.tone}`} aria-hidden="true">
          <span className="bar__spent" style={{ width: `${bar.spent * 100}%` }} />
          <span className="bar__remaining" style={{ width: `${bar.remaining * 100}%` }} />
        </span>
        <span className="cat__note">
          {note.kind === 'extra' && (
            <>
              gastado {eur(note.spent)} ·{' '}
              <strong className="cat__extra">EXTRA +{eur(note.extra)}</strong>
            </>
          )}
          {note.kind === 'covered' && (
            <>
              gastado {eur(note.spent)} ·{' '}
              <strong className="cat__extra">se pasa {eur(note.covered)}</strong> (lo cubre la
              bolsa)
            </>
          )}
          {note.kind === 'normal' && (
            <>
              gastado {eur(note.spent)}
              {note.remaining > 0 && <> · quedan {eur(note.remaining)} previstos</>}
            </>
          )}
        </span>
      </button>

      {open && (
        <div className="cat__detail" id={detailId}>
          <BudgetEditor
            // Al guardar cambian los valores y el editor vuelve a partir de ellos.
            key={`${row.prevision}/${row.original}`}
            monthId={monthId}
            categoryId={row.id}
            values={{ prevision: row.prevision, original: row.original }}
            readOnly={readOnly}
            originalHint={
              onlyThisMonth
                ? 'Se cambia en «Editar categoría».'
                : 'Se cambia en Ajustes › Categorías.'
            }
            onSaved={onChanged}
          />
          {reordering ? (
            <MovementReorder
              movements={shown}
              marks={marks}
              onCancel={() => setReordering(false)}
              onSaved={(ids) => {
                setSaved({ for: movements, ids });
                setReordering(false);
                onChanged();
              }}
            />
          ) : movements.length === 0 ? (
            <p className="placeholder">Sin movimientos este mes.</p>
          ) : (
            <MovementEntries
              movements={shown}
              marks={marks}
              onEdit={onEditMovement}
              onPayJar={readOnly ? undefined : onPayJar}
              onEditGroup={
                readOnly
                  ? undefined
                  : (name, members) => setGrouping({ group: { name, movements: members } })
              }
            />
          )}
          {!readOnly && !reordering && (
            <div className="cat__actions">
              <button className="button cat__add" type="button" onClick={() => onAdd(row.id)}>
                + Añadir aquí
              </button>
              {canReorder && (
                <button className="button" type="button" onClick={() => setReordering(true)}>
                  Reordenar
                </button>
              )}
              {canGroup && (
                <button
                  className="button"
                  type="button"
                  onClick={() => setGrouping({ group: null })}
                >
                  Agrupar
                </button>
              )}
              {onlyThisMonth && (
                <button className="button" type="button" onClick={() => onEditCategory(row)}>
                  Editar categoría
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {grouping && (
        <PayGroupForm
          movements={shown}
          recurring={marks.recurring}
          group={grouping.group}
          onClose={() => setGrouping(null)}
          onSaved={() => {
            setGrouping(null);
            onChanged();
          }}
        />
      )}
    </li>
  );
}
