import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import type { Movement, MovementStatus, RecurringById } from '../../domain';
import { useExpandable } from './expandAll';
import {
  STATUS_LABEL,
  dayMonth,
  groupMonthMovements,
  isJarMovement,
  jarBalanceText,
  printAmount,
  printDay,
  movementAmountText,
  movementItemKey,
  savedLinkOf,
  sumJarBalances,
} from '../../domain';

/** Lo que hace falta para pintar las marcas de un movimiento. */
export interface MovementMarksInfo {
  /** Mes que se ve: una fecha de otro mes sale con su mes ("24/12"). */
  ym: number;
  /** Último revisado en el banco (🚩). */
  checkpointId: string | null;
  /** Primer gasto imputado del mes (amarillo). */
  firstId: string | null;
  /** Recurrentes por id: dicen qué es hucha (lila) y a qué superhucha pertenece. */
  recurring: RecurringById;
  /**
   * Saldo de cada hucha hasta el mes que se ve (spec 01 §7), por id de recurrente. Sin él, o sin
   * la hucha en el mapa, no sale saldo.
   */
  jarBalances?: ReadonlyMap<string, number>;
  /** Pago resaltado al llegar desde "Ver en el mes" (dura 2 s). */
  focusId?: string | null;
}

/** ¿Está entre estos pagos el que hay que resaltar? */
export const hasFocus = (movements: readonly Movement[], marks: MovementMarksInfo): boolean =>
  marks.focusId != null && movements.some((m) => m.id === marks.focusId);

/** "Llevas 54,00 €" bajo el concepto de una hucha o de una superhucha. */
function JarBalance({ balance }: { balance: number | null | undefined }) {
  if (balance == null) return null;
  return <span className="mov__saldo">{jarBalanceText(balance)}</span>;
}

export function StatusDot({ status }: { status: MovementStatus }) {
  return (
    <span className={`mov__dot mov__dot--${status}`} aria-label={STATUS_LABEL[status]} role="img" />
  );
}

export function AmountText({ amount }: { amount: number }) {
  return (
    <span className={`mov__amount${amount < 0 ? ' mov__amount--in' : ''}`}>
      {movementAmountText(amount)}
    </span>
  );
}

interface EntryProps {
  movement: Movement;
  marks: MovementMarksInfo;
  onEdit(m: Movement): void;
  /** Vista de hoja (PC): importe en una celda de color a la izquierda, sin "€". */
  sheet?: boolean;
}

/** Celda del importe en la vista de hoja: fondo según el estado y borde amarillo si es el 1.º. */
function AmountCell({
  amount,
  status,
  first,
}: {
  amount: number;
  status: MovementStatus;
  first?: boolean;
}) {
  return (
    <span
      className={`mov__cell mov__cell--${status}${first ? ' mov__cell--first' : ''}${amount < 0 ? ' mov__cell--in' : ''}`}
      title={STATUS_LABEL[status]}
    >
      {printAmount(amount)}
    </span>
  );
}

/** Marcas delante del concepto: primer gasto (amarillo), marcador del banco y parte de otro. */
export function MovementMarkIcons({
  movement: m,
  marks,
}: {
  movement: Movement;
  marks: MovementMarksInfo;
}) {
  // Pago ya hecho enlazado a un abono o a una hucha (spec 07 §11).
  const link = savedLinkOf(m, marks.recurring);
  return (
    <>
      {m.id === marks.firstId && (
        <span className="mov__first" role="img" aria-label="Primer gasto del mes">
          1.º
        </span>
      )}
      {m.id === marks.checkpointId && (
        <span role="img" aria-label="Último revisado en el banco">
          🚩{' '}
        </span>
      )}
      {m.covers_movement_id && (
        <span className="mov__link" role="img" aria-label="Parte de otra persona">
          🔗
        </span>
      )}
      {m.offsets_movement_id && (
        <span className="mov__link" role="img" aria-label="Ajuste de una devolución">
          🔗
        </span>
      )}
      {link && (
        <span
          className="mov__link"
          role="img"
          aria-label={link.kind === 'hucha' ? 'Aportación a una hucha' : 'Pago de Atrasos'}
        >
          🔗
        </span>
      )}
    </>
  );
}

function MovementButton({ movement: m, marks, onEdit, sheet }: EntryProps) {
  const jar = isJarMovement(m, marks.recurring);
  const focused = m.id === marks.focusId;
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ block: 'center', inline: 'center' });
  }, [focused]);
  const className = `mov${sheet ? ' mov--sheet' : ''}${jar ? ' mov--hucha' : ''}${focused ? ' mov--focus' : ''}`;
  if (sheet) {
    return (
      <button ref={ref} className={className} type="button" onClick={() => onEdit(m)}>
        <AmountCell amount={m.amount} status={m.status} first={m.id === marks.firstId} />
        <span className="mov__concept">
          <MovementMarkIcons movement={m} marks={marks} />
          {m.concept}
          {jar && m.recurring_id && <JarBalance balance={marks.jarBalances?.get(m.recurring_id)} />}
        </span>
        <span className="mov__date">{printDay(m.date, marks.ym)}</span>
      </button>
    );
  }
  return (
    <button ref={ref} className={className} type="button" onClick={() => onEdit(m)}>
      <StatusDot status={m.status} />
      <span className="mov__concept">
        <MovementMarkIcons movement={m} marks={marks} />
        {m.concept}
        {jar && m.recurring_id && <JarBalance balance={marks.jarBalances?.get(m.recurring_id)} />}
      </span>
      <span className="mov__date">{dayMonth(m.date)}</span>
      <AmountText amount={m.amount} />
    </button>
  );
}

interface JarProps {
  name: string;
  movements: Movement[];
  total: number;
  status: MovementStatus;
  marks: MovementMarksInfo;
  onEdit(m: Movement): void;
  /** Pagar todas sus previstas desde la raíz; sin él (mes cerrado) no hay botón. */
  onPay?(name: string, movements: Movement[]): void;
  /** Vista de hoja (PC): siempre abierta y con el importe en una celda. */
  sheet?: boolean;
}

/** Cabecera de una superhucha o de un grupo en la vista de hoja: no se pliega. */
function SheetHead({
  className,
  total,
  status,
  children,
}: {
  className: string;
  total: number;
  status: MovementStatus;
  children: ReactNode;
}) {
  return (
    <div className={`mov mov--sheet ${className}`}>
      <AmountCell amount={total} status={status} />
      {children}
    </div>
  );
}

/**
 * Superhucha: una línea con la suma; al tocarla se ven sus huchas (un nivel más). Si le quedan
 * huchas previstas, el botón «Pagar» las paga todas de una vez.
 */
function JarGroupEntry({ name, movements, total, status, marks, onEdit, onPay, sheet }: JarProps) {
  const [expanded, setOpen] = useExpandable(hasFocus(movements, marks));
  const open = sheet || expanded;
  const listId = useId();
  const canPay = onPay !== undefined && status === 'previsto';
  const balance = marks.jarBalances
    ? sumJarBalances(
        movements.flatMap((m) => m.recurring_id ?? []),
        marks.jarBalances,
      )
    : null;
  return (
    <>
      <div className="jar-head">
        {sheet ? (
          <SheetHead className="mov--hucha" total={total} status={status}>
            <span className="mov__jar-name">
              <span className="mov__jar">
                {name}
                <span className="mov__count">
                  {movements.length} {movements.length === 1 ? 'hucha' : 'huchas'}
                </span>
              </span>
              <JarBalance balance={balance} />
            </span>
          </SheetHead>
        ) : (
          <button
            className="mov mov--hucha"
            type="button"
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpen((o) => !o)}
          >
            <StatusDot status={status} />
            <span className="mov__jar-name">
              <span className="mov__jar">
                {open ? '▾' : '▸'} {name}
                <span className="mov__count">
                  {movements.length} {movements.length === 1 ? 'hucha' : 'huchas'}
                </span>
              </span>
              <JarBalance balance={balance} />
            </span>
            <span />
            <AmountText amount={total} />
          </button>
        )}
        {canPay && (
          <button
            className="button jar-head__pay"
            type="button"
            aria-label={`Pagar ${name}`}
            onClick={() => onPay(name, movements)}
          >
            Pagar
          </button>
        )}
      </div>
      {open && (
        <ul className="mov-list mov-list--jar" id={listId}>
          {movements.map((m) => (
            <li key={m.id}>
              <MovementButton movement={m} marks={marks} onEdit={onEdit} sheet={sheet} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

interface PayGroupProps {
  name: string;
  movements: Movement[];
  total: number;
  status: MovementStatus;
  marks: MovementMarksInfo;
  onEdit(m: Movement): void;
  /** Editar el grupo (nombre, pagos, desagrupar); sin él (mes cerrado) no hay botón. */
  onEditGroup?(name: string, movements: Movement[]): void;
  /** Vista de hoja (PC): siempre abierto y con el importe en una celda. */
  sheet?: boolean;
}

/**
 * Grupo de pagos (azul): una línea con el nombre y la suma; al tocarla se ven sus pagos, cada
 * uno editable. «Editar» cambia el nombre, los pagos o lo deshace.
 */
function PayGroupEntry({
  name,
  movements,
  total,
  status,
  marks,
  onEdit,
  onEditGroup,
  sheet,
}: PayGroupProps) {
  const [expanded, setOpen] = useExpandable(hasFocus(movements, marks));
  const open = sheet || expanded;
  const listId = useId();
  return (
    <>
      <div className="jar-head jar-head--grupo">
        {sheet ? (
          <SheetHead className="mov--grupo" total={total} status={status}>
            <span className="mov__group">
              {name}
              <span className="mov__count">{movements.length} pagos</span>
            </span>
          </SheetHead>
        ) : (
          <button
            className="mov mov--grupo"
            type="button"
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpen((o) => !o)}
          >
            <StatusDot status={status} />
            <span className="mov__group">
              {open ? '▾' : '▸'} {name}
              <span className="mov__count">{movements.length} pagos</span>
            </span>
            <span />
            <AmountText amount={total} />
          </button>
        )}
        {onEditGroup && (
          <button
            className="button jar-head__pay"
            type="button"
            aria-label={`Editar el grupo ${name}`}
            onClick={() => onEditGroup(name, movements)}
          >
            Editar
          </button>
        )}
      </div>
      {open && (
        <ul className="mov-list mov-list--grupo" id={listId}>
          {movements.map((m) => (
            <li key={m.id}>
              <MovementButton movement={m} marks={marks} onEdit={onEdit} sheet={sheet} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

interface Props {
  movements: Movement[];
  marks: MovementMarksInfo;
  onEdit(m: Movement): void;
  onPayJar?(name: string, movements: Movement[]): void;
  onEditGroup?(name: string, movements: Movement[]): void;
  /**
   * Vista de hoja (PC, spec 03 § Mes en pantallas anchas): importe en una celda de color a la
   * izquierda, y superhuchas y grupos siempre abiertos.
   */
  sheet?: boolean;
}

/**
 * Movimientos de una categoría, con las huchas de una misma superhucha agrupadas (lila) y los
 * grupos de pagos en una línea azul.
 */
export function MovementEntries({ movements, marks, onEdit, onPayJar, onEditGroup, sheet }: Props) {
  const items = groupMonthMovements(movements, marks.recurring);
  return (
    <ul className="mov-list">
      {items.map((item) =>
        item.kind === 'movement' ? (
          <li key={item.movement.id}>
            <MovementButton movement={item.movement} marks={marks} onEdit={onEdit} sheet={sheet} />
          </li>
        ) : item.kind === 'jar' ? (
          <li key={movementItemKey(item)}>
            <JarGroupEntry
              name={item.name}
              movements={item.movements}
              total={item.total}
              status={item.status}
              marks={marks}
              onEdit={onEdit}
              onPay={onPayJar}
              sheet={sheet}
            />
          </li>
        ) : (
          <li key={movementItemKey(item)}>
            <PayGroupEntry
              name={item.name}
              movements={item.movements}
              total={item.total}
              status={item.status}
              marks={marks}
              onEdit={onEdit}
              onEditGroup={onEditGroup}
              sheet={sheet}
            />
          </li>
        ),
      )}
    </ul>
  );
}
