import { useId, useState } from 'react';
import type { Category, CategoryRow, Movement } from '../../domain';
import { categoryBar, categoryNote, dayMonth, eur, movementAmountText } from '../../domain';
import { BudgetEditor } from './BudgetEditor';

interface Props {
  row: CategoryRow<Category>;
  movements: Movement[];
  checkpointId: string | null;
  monthId: string;
  /** Mes cerrado: el detalle es de solo lectura. */
  readOnly: boolean;
  /** Algo del mes ha cambiado: hay que recargar. */
  onChanged(): void;
  /** "+ Añadir aquí": nuevo movimiento con esta categoría. */
  onAdd(categoryId: string): void;
  onEditMovement(m: Movement): void;
}

/** Fila de categoría: nombre, chip de bolsa, total, barra y texto; al tocarla se despliega. */
export function CategoryRowView({
  row,
  movements,
  checkpointId,
  monthId,
  readOnly,
  onChanged,
  onAdd,
  onEditMovement,
}: Props) {
  const [open, setOpen] = useState(false);
  const detailId = useId();
  const bar = categoryBar(row);
  const note = categoryNote(row);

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
              gastado {eur(note.spent)} · se pasa {eur(note.covered)} (lo cubre la bolsa)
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
            onSaved={onChanged}
          />
          {movements.length === 0 ? (
            <p className="placeholder">Sin movimientos este mes.</p>
          ) : (
            <ul className="mov-list">
              {movements.map((m) => (
                <li key={m.id}>
                  <button className="mov" type="button" onClick={() => onEditMovement(m)}>
                    <span
                      className={`mov__dot mov__dot--${m.status}`}
                      aria-label={m.status === 'previsto' ? 'Previsto' : 'Cobrado'}
                      role="img"
                    />
                    <span className="mov__concept">
                      {m.id === checkpointId && (
                        <span role="img" aria-label="Último revisado en el banco">
                          🚩{' '}
                        </span>
                      )}
                      {m.concept}
                    </span>
                    <span className="mov__date">{dayMonth(m.date)}</span>
                    <span className={`mov__amount${m.amount < 0 ? ' mov__amount--in' : ''}`}>
                      {movementAmountText(m.amount)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!readOnly && (
            <button className="button cat__add" type="button" onClick={() => onAdd(row.id)}>
              + Añadir aquí
            </button>
          )}
        </div>
      )}
    </li>
  );
}
