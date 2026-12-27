import { Link } from 'react-router';
import { focusState } from './focusMovement';

interface Props {
  ym: number;
  /** Pago que se enseña y se resalta; null para abrir solo el mes. */
  movementId: string | null;
  className?: string;
}

/** "Ver en el mes" (Atrasos y Banco): abre el mes y resalta allí el pago (spec 03). */
export function SeeInMonth({ ym, movementId, className = '' }: Props) {
  return (
    <Link className={`button ${className}`.trim()} to={`/mes/${ym}`} state={focusState(movementId)}>
      Ver en el mes
    </Link>
  );
}
