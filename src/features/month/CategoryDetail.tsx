import { useState } from 'react';
import type { Category, CategoryRow, Movement } from '../../domain';
import { groupMonthMovements, payGroupCandidates } from '../../domain';
import { BudgetEditor } from './BudgetEditor';
import { MovementEntries } from './MovementEntries';
import type { MovementMarksInfo } from './MovementEntries';
import { MovementReorder } from './MovementReorder';
import { PayGroupForm } from './PayGroupForm';

export interface CategoryDetailProps {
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

/**
 * Detalle de una categoría en el mes: previsto editable, original, movimientos y los botones
 * "+ Añadir aquí", "Reordenar", "Agrupar" y "Editar categoría". En el móvil se despliega bajo la
 * fila; en PC se abre en un modal.
 */
export function CategoryDetail({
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
}: CategoryDetailProps) {
  const [reordering, setReordering] = useState(false);
  /**
   * Orden recién guardado, para no ver el antiguo mientras se recarga el mes. Solo vale para la
   * lista `movements` con la que se guardó: al llegar la recargada se descarta.
   */
  const [saved, setSaved] = useState<{ for: Movement[]; ids: string[] } | null>(null);
  const shown = saved?.for === movements ? byIds(movements, saved.ids) : movements;
  /** Formulario de grupo de pagos abierto: `group` null para agrupar pagos sueltos. */
  const [grouping, setGrouping] = useState<{
    group: { name: string; movements: Movement[] } | null;
  } | null>(null);
  const canReorder = !readOnly && groupMonthMovements(movements, marks.recurring).length > 1;
  const canGroup = !readOnly && payGroupCandidates(movements, marks.recurring).length > 1;
  const onlyThisMonth = row.month_id != null;

  return (
    <>
      <BudgetEditor
        // Al guardar cambian los valores y el editor vuelve a partir de ellos.
        key={`${row.prevision}/${row.original}`}
        monthId={monthId}
        categoryId={row.id}
        values={{ prevision: row.prevision, original: row.original }}
        readOnly={readOnly}
        originalHint={
          onlyThisMonth ? 'Se cambia en «Editar categoría».' : 'Se cambia en Ajustes › Categorías.'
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
            <button className="button" type="button" onClick={() => setGrouping({ group: null })}>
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
    </>
  );
}
