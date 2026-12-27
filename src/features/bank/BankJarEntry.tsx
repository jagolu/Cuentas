import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import type { Movement } from '../../domain';
import { eur } from '../../domain';
import { MovementLine } from './MovementLine';

interface Props {
  /** Alias de la superhucha. */
  name: string;
  /** Sus huchas previstas en el mes. */
  movements: Movement[];
  total: number;
  /** Categorías de sus huchas, para la línea pequeña. */
  detail: string;
  /** "Ver en el mes" de la superhucha: lleva a su primera hucha prevista. */
  see?: ReactNode;
  /** Botón «Cobrado» de la raíz; sin él (mes cerrado) no hay acción. */
  onCharge?(): void;
  /** Acciones de cada hucha al desplegar (cambiar el importe de una sola; se cobra entera). */
  actionFor(m: Movement): ReactNode;
}

/**
 * Superhucha en Banco: un único pago (p. ej. «Gaticos · 51 €») que se cobra entero; al tocarla
 * se ve el desglose de sus huchas.
 */
export function BankJarEntry({ name, movements, total, detail, see, onCharge, actionFor }: Props) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  return (
    <>
      <div className="bank-mov bank-mov--hucha">
        <span className="mov__dot mov__dot--previsto" aria-label="Previsto" role="img" />
        <button
          className="bank-mov__main bank-jar__toggle"
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((o) => !o)}
        >
          <span className="mov__jar">
            {open ? '▾' : '▸'} {name}
            <span className="mov__count">
              {movements.length} {movements.length === 1 ? 'hucha' : 'huchas'}
            </span>
          </span>
          <span className="mov__date">{detail}</span>
        </button>
        <span className="mov__amount">{eur(total)}</span>
        {(see || onCharge) && (
          <span className="bank__actions">
            {see}
            {onCharge && (
              <button className="button bank__charge" type="button" onClick={onCharge}>
                Cobrado
              </button>
            )}
          </span>
        )}
      </div>
      {open && (
        <ul className="mov-list mov-list--jar" id={listId}>
          {movements.map((m) => (
            <li key={m.id}>
              <MovementLine movement={m} action={actionFor(m)} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
