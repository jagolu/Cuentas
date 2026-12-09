import { useState } from 'react';
import { Modal } from '../../components/Modal';
import type { Category, Movement } from '../../domain';
import {
  dayMonth,
  isJarMovement,
  movementAmountText,
  validationCountText,
  validationList,
} from '../../domain';
import { AmountText, MovementMarkIcons, StatusDot } from './MovementEntries';
import type { MovementMarksInfo } from './MovementEntries';

interface Props {
  movements: Movement[];
  categories: Category[];
  marks: MovementMarksInfo;
  onClose(): void;
}

/**
 * «Validar»: los pagos del mes, del más antiguo al más reciente y los previstos al final, para
 * repasarlos con el extracto del banco. El ✓ quita el pago de la lista. Las validaciones no se guardan: cada vez que se abre
 * se empieza de cero, con todos los pagos. Se puede usar en cualquier momento, también con el mes
 * cerrado. No se editan ni se borran pagos desde aquí.
 */
export function ValidateModal({ movements, categories, marks, onClose }: Props) {
  /** Validados en esta ronda, el último al final (para «Deshacer»). Se pierden al cerrar. */
  const [done, setDone] = useState<string[]>([]);

  const items = validationList(movements, categories, new Set(done));
  const last = done.length > 0 ? movements.find((m) => m.id === done.at(-1)) : undefined;

  return (
    <Modal title="Validar pagos" onClose={onClose}>
      <p className="validate__hint">
        Compáralos con el extracto del banco. Con ✓ el pago sale de la lista. No se guarda: cada vez
        que abres «Validar» empiezas de cero.
      </p>
      <p className="validate__count" role="status">
        {validationCountText(items.length)}
      </p>
      {items.length > 0 && (
        <ul className="validate__list">
          {items.map(({ movement: m, categoryName }) => (
            <li
              key={m.id}
              className={`validate__row${isJarMovement(m, marks.recurring) ? ' mov--hucha' : ''}`}
            >
              <StatusDot status={m.status} />
              <span className="validate__text">
                <span className="mov__concept">
                  <MovementMarkIcons movement={m} marks={marks} />
                  {m.concept || '(sin concepto)'}
                </span>
                <span className="validate__meta">
                  {dayMonth(m.date)}
                  {categoryName && ` · ${categoryName}`}
                </span>
              </span>
              <AmountText amount={m.amount} />
              <button
                className="validate__check"
                type="button"
                aria-label={`Validar ${m.concept}`}
                onClick={() => setDone((d) => [...d, m.id])}
              >
                ✓
              </button>
            </li>
          ))}
        </ul>
      )}
      {last && (
        <p className="validate__undo">
          <span>
            «{last.concept}» ({movementAmountText(last.amount)}) validado.
          </span>
          <button className="button" type="button" onClick={() => setDone((d) => d.slice(0, -1))}>
            Deshacer
          </button>
        </p>
      )}
    </Modal>
  );
}
