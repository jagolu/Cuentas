import { useEffect, useRef, useState } from 'react';
import { useRepo } from '../../data/RepoContext';
import type { MonthMovementItem, Movement } from '../../domain';
import {
  dayMonth,
  groupMonthMovements,
  isJarMovement,
  moveMovementItem,
  movementItemIds,
  movementItemKey,
} from '../../domain';
import { AmountText, StatusDot } from './MovementEntries';
import type { MovementMarksInfo } from './MovementEntries';

interface Props {
  movements: Movement[];
  marks: MovementMarksInfo;
  onCancel(): void;
  /** Orden guardado: ids en el orden nuevo. */
  onSaved(ids: string[]): void;
}

function itemLabel(item: MonthMovementItem): string {
  return item.kind === 'movement' ? item.movement.concept : item.name;
}

function ItemLine({ item, marks }: { item: MonthMovementItem; marks: MovementMarksInfo }) {
  if (item.kind === 'group') {
    return (
      <div className="mov mov--grupo">
        <StatusDot status={item.status} />
        <span className="mov__group">
          {item.name}
          <span className="mov__count">{item.movements.length} pagos</span>
        </span>
        <span />
        <AmountText amount={item.total} />
      </div>
    );
  }
  if (item.kind === 'jar') {
    return (
      <div className="mov mov--hucha">
        <StatusDot status={item.status} />
        <span className="mov__jar">
          {item.name}
          <span className="mov__count">
            {item.movements.length} {item.movements.length === 1 ? 'hucha' : 'huchas'}
          </span>
        </span>
        <span />
        <AmountText amount={item.total} />
      </div>
    );
  }
  const m = item.movement;
  return (
    <div className={`mov${isJarMovement(m, marks.recurring) ? ' mov--hucha' : ''}`}>
      <StatusDot status={m.status} />
      <span className="mov__concept">{m.concept}</span>
      <span className="mov__date">{dayMonth(m.date)}</span>
      <AmountText amount={m.amount} />
    </div>
  );
}

/**
 * Modo «Reordenar» del detalle de una categoría: flechas ↑ ↓ en cada pago (una superhucha o un
 * grupo de pagos se mueve entero) y «Guardar orden». El orden vale solo para este mes.
 */
export function MovementReorder({ movements, marks, onCancel, onSaved }: Props) {
  const repo = useRepo();
  const [initial] = useState(() => groupMonthMovements(movements, marks.recurring));
  const [items, setItems] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  /** Flecha que hay que volver a enfocar tras mover (el botón pulsado viaja con su fila). */
  const [focus, setFocus] = useState<{ key: string; dir: 'up' | 'down' } | null>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());

  const changed = items.map(movementItemKey).join('\n') !== initial.map(movementItemKey).join('\n');

  useEffect(() => {
    if (!focus) return;
    const own = buttons.current.get(`${focus.key}:${focus.dir}`);
    // En el borde su flecha se desactiva: se enfoca la otra.
    const other = buttons.current.get(`${focus.key}:${focus.dir === 'up' ? 'down' : 'up'}`);
    (own && !own.disabled ? own : other)?.focus();
  }, [focus, items]);

  function move(index: number, delta: number) {
    const item = items[index];
    if (!item) return;
    setItems(moveMovementItem(items, index, delta));
    setFocus({ key: movementItemKey(item), dir: delta < 0 ? 'up' : 'down' });
    setStatus(`${itemLabel(item)}: puesto ${index + delta + 1} de ${items.length}.`);
  }

  async function handleSave() {
    if (!changed) {
      onCancel();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const ids = movementItemIds(items);
      await repo.reorderMovements(ids);
      onSaved(ids);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el orden.');
      setBusy(false);
    }
  }

  const ref = (key: string) => (el: HTMLButtonElement | null) => {
    if (el) buttons.current.set(key, el);
    else buttons.current.delete(key);
  };

  return (
    <div className="reorder">
      <ol className="mov-list" aria-label="Orden de los pagos">
        {items.map((item, i) => {
          const key = movementItemKey(item);
          const label = itemLabel(item);
          return (
            <li key={key} className="reorder__row">
              <ItemLine item={item} marks={marks} />
              <button
                ref={ref(`${key}:up`)}
                className="button reorder__arrow"
                type="button"
                aria-label={`Subir ${label}`}
                disabled={busy || i === 0}
                onClick={() => move(i, -1)}
              >
                ↑
              </button>
              <button
                ref={ref(`${key}:down`)}
                className="button reorder__arrow"
                type="button"
                aria-label={`Bajar ${label}`}
                disabled={busy || i === items.length - 1}
                onClick={() => move(i, 1)}
              >
                ↓
              </button>
            </li>
          );
        })}
      </ol>
      <p className="visually-hidden" aria-live="polite">
        {status}
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="cat__actions">
        <button
          className="button button--primary"
          type="button"
          disabled={busy}
          onClick={() => void handleSave()}
        >
          {busy ? 'Guardando…' : 'Guardar orden'}
        </button>
        <button className="button" type="button" disabled={busy} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
