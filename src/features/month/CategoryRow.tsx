import { useId } from 'react';
import { categoryBar, categoryNote, eur } from '../../domain';
import { CategoryDetail } from './CategoryDetail';
import type { CategoryDetailProps } from './CategoryDetail';
import { useExpandable } from './expandAll';
import { hasFocus } from './MovementEntries';

/** Fila de categoría: nombre, chip de bolsa, total, barra y texto; al tocarla se despliega. */
export function CategoryRowView(props: CategoryDetailProps) {
  const { row, movements, marks } = props;
  const [open, setOpen] = useExpandable(hasFocus(movements, marks));
  const detailId = useId();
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
          <CategoryDetail {...props} />
        </div>
      )}
    </li>
  );
}
