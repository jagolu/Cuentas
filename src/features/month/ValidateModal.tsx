import { useState } from 'react';
import { Modal } from '../../components/Modal';
import type { Category, Movement } from '../../domain';
import {
  dayMonth,
  isJarMovement,
  movementAmountText,
  validationCountText,
  validationItemLabel,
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
 * repasarlos con el extracto del banco. Una superhucha sale como un único pago (alias y suma),
 * como en Banco. El ✓ quita el pago de la lista. Las validaciones no se guardan: cada vez que se abre
 * se empieza de cero, con todos los pagos. Se puede usar en cualquier momento, también con el mes
 * cerrado. No se editan ni se borran pagos desde aquí.
 */
export function ValidateModal({ movements, categories, marks, onClose }: Props) {
  /** Claves validadas en esta ronda, la última al final (para «Deshacer»). Se pierden al cerrar. */
  const [done, setDone] = useState<string[]>([]);

  const all = validationList(movements, categories, marks.recurring);
  const items = validationList(movements, categories, marks.recurring, new Set(done));
  const lastItem = done.length > 0 ? all.find((i) => i.key === done.at(-1)) : undefined;
  const last = lastItem && validationItemLabel(lastItem);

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
          {items.map((item) => {
            const { concept, amount } = validationItemLabel(item);
            const m = item.kind === 'movement' ? item.movement : undefined;
            const hucha = m ? isJarMovement(m, marks.recurring) : true;
            const status = item.kind === 'jar' ? item.status : item.movement.status;
            const date = item.kind === 'jar' ? item.date : item.movement.date;
            return (
              <li key={item.key} className={`validate__row${hucha ? ' mov--hucha' : ''}`}>
                <StatusDot status={status} />
                <span className="validate__text">
                  <span className="mov__concept">
                    {m && <MovementMarkIcons movement={m} marks={marks} />}
                    {item.kind === 'jar' ? (
                      <span className="mov__jar">
                        {item.name}
                        <span className="mov__count">
                          {item.movements.length} {item.movements.length === 1 ? 'hucha' : 'huchas'}
                        </span>
                      </span>
                    ) : (
                      concept || '(sin concepto)'
                    )}
                  </span>
                  <span className="validate__meta">
                    {dayMonth(date)}
                    {item.categoryName && ` · ${item.categoryName}`}
                  </span>
                </span>
                <AmountText amount={amount} />
                <button
                  className="validate__check"
                  type="button"
                  aria-label={`Validar ${concept}`}
                  onClick={() => setDone((d) => [...d, item.key])}
                >
                  ✓
                </button>
              </li>
            );
          })}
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
