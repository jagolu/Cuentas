import type { ReactNode } from 'react';
import type { Movement } from '../../domain';
import { dayMonth, movementAmountText } from '../../domain';

interface Props {
  movement: Movement;
  /** Segunda línea pequeña (mes, categoría…). */
  detail?: string;
  flag?: boolean;
  /** Botón a la derecha (p. ej. "Cobrado"). */
  action?: ReactNode;
}

/** Movimiento de solo lectura en la pantalla Banco. */
export function MovementLine({ movement: m, detail, flag = false, action }: Props) {
  return (
    <div className="bank-mov">
      <span
        className={`mov__dot mov__dot--${m.status}`}
        aria-label={m.status === 'previsto' ? 'Previsto' : 'Cobrado'}
        role="img"
      />
      <span className="bank-mov__main">
        <span className="mov__concept">
          {flag && (
            <span role="img" aria-label="Último revisado en el banco">
              🚩{' '}
            </span>
          )}
          {m.concept}
        </span>
        <span className="mov__date">
          {dayMonth(m.date)}
          {detail ? ` · ${detail}` : ''}
        </span>
      </span>
      <span className={`mov__amount${m.amount < 0 ? ' mov__amount--in' : ''}`}>
        {movementAmountText(m.amount)}
      </span>
      {action}
    </div>
  );
}
