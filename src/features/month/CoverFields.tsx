import { useState } from 'react';
import { MoneyInput } from '../../components/MoneyInput';
import type {
  CoverFormErrors,
  CoverFormValues,
  CoverPersonValues,
  Debt,
  Movement,
} from '../../domain';
import { RepayFields } from '../atrasos/RepayFields';
import {
  amountText,
  coverDebtOptions,
  eur,
  NEW_COVER_DEBT,
  parseAmount,
  r2,
  remainingShare,
} from '../../domain';

interface Props {
  /** Prefijo para los ids de los campos (`useId` del formulario). */
  ids: string;
  value: CoverFormValues;
  onChange(next: CoverFormValues): void;
  /** Errores a la vista (vacío hasta el primer "Guardar"). */
  errors: CoverFormErrors | undefined;
  debts: Debt[];
  /** Importe del gasto tal cual se escribió, en positivo (NaN si no es válido). */
  amount: number;
  /** Partes ya guardadas, para «Me lo ha pagado» (spec 07 §8.8). */
  parts?: SavedPart[];
  /** Se apuntó o se deshizo un pago: recargar y cerrar. */
  onRepayChanged?(): void;
  /** «Deshacer» de una parte pagada (abono A). */
  onUndoRepay?(paymentId: string): void;
  /** Con el mes cerrado no se apunta ni se deshace nada. */
  readOnly?: boolean;
}

/** La parte guardada de una persona: su compensación K, su abono A y cuándo la pagó (o null). */
export interface SavedPart {
  debtId: string;
  cover: Movement;
  paymentId: string;
  repaidWhen: string | null;
}

const emptyPerson = (): CoverPersonValues => ({ debtId: '', newName: '', share: '' });

/**
 * Filas de "Lo pagué por otra persona" (spec 07 §8.2 y §8.6): una por persona, con "Quién",
 * "Nombre" (persona nueva) y "Su parte", y el botón "+ Añadir otra persona".
 */
export function CoverFields({
  ids,
  value,
  onChange,
  errors,
  debts,
  amount,
  parts = [],
  onRepayChanged,
  onUndoRepay,
  readOnly = false,
}: Props) {
  const { people } = value;
  /** Persona (deuda) con «Me lo ha pagado» desplegado. */
  const [repaying, setRepaying] = useState<string | null>(null);
  const options = coverDebtOptions(debts);
  const many = people.length > 1;

  const setPerson = (index: number, patch: Partial<CoverPersonValues>) =>
    onChange({ ...value, people: people.map((p, i) => (i === index ? { ...p, ...patch } : p)) });

  const remove = (index: number) =>
    onChange({ ...value, people: people.filter((_, i) => i !== index) });

  function add() {
    const chosen = new Set(people.map((p) => p.debtId));
    const free = [...options.open, ...options.closed].filter((d) => !chosen.has(d.id));
    const rest = remainingShare(amount, people);
    const person: CoverPersonValues = {
      ...emptyPerson(),
      debtId: free.length === 0 ? NEW_COVER_DEBT : '',
      share: rest > 0 ? amountText(rest) : '',
    };
    onChange({ ...value, people: [...people, person] });
  }

  // "Tu parte": el gasto menos lo que se ha repartido (solo con varias personas).
  // Si las partes se pasan del gasto no se muestra (al guardar sale el error).
  const shared = people.reduce((sum, p) => {
    const share = parseAmount(p.share);
    return Number.isFinite(share) && share > 0 ? sum + share : sum;
  }, 0);
  const mine =
    many && Number.isFinite(amount) && amount > 0 && r2(shared) <= r2(amount)
      ? remainingShare(amount, people)
      : null;

  return (
    <>
      {people.map((p, i) => {
        // En cada fila no salen las deudas que ya están elegidas en otra.
        const taken = new Set(people.filter((_, j) => j !== i).map((o) => o.debtId));
        const open = options.open.filter((d) => !taken.has(d.id));
        const closed = options.closed.filter((d) => !taken.has(d.id));
        const e = errors?.people[i];
        const id = `${ids}-cover-${i}`;
        const part = parts.find((x) => x.debtId === p.debtId);
        // Pagada: ni la persona ni su parte se cambian (spec 07 §8.8).
        const locked = Boolean(part?.repaidWhen);
        const name = debts.find((d) => d.id === part?.debtId)?.name ?? '';
        return (
          <div className={many ? 'cover-person' : 'cover-person cover-person--single'} key={i}>
            {many && (
              <div className="cover-person__head">
                <span className="field__label">Persona {i + 1}</span>
                {!locked && (
                  <button
                    className="button button--danger-outline"
                    type="button"
                    onClick={() => remove(i)}
                  >
                    Quitar
                  </button>
                )}
              </div>
            )}
            <div className="field">
              <label className="field__label" htmlFor={`${id}-debt`}>
                Quién
              </label>
              <select
                id={`${id}-debt`}
                className="field__input"
                value={p.debtId}
                onChange={(ev) => setPerson(i, { debtId: ev.target.value })}
                aria-invalid={Boolean(e?.debt) || undefined}
                disabled={locked}
              >
                {!p.debtId && <option value="">Elige quién te lo debe</option>}
                {open.length > 0 && (
                  <optgroup label="Te deben">
                    {open.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {closed.length > 0 && (
                  <optgroup label="Saldadas (se reabre)">
                    {closed.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                <option value={NEW_COVER_DEBT}>+ Nueva persona…</option>
              </select>
              {e?.debt && <span className="form-error">{e.debt}</span>}
            </div>
            {p.debtId === NEW_COVER_DEBT && (
              <div className="field">
                <label className="field__label" htmlFor={`${id}-name`}>
                  Nombre
                </label>
                <input
                  id={`${id}-name`}
                  className="field__input"
                  type="text"
                  autoComplete="off"
                  value={p.newName}
                  onChange={(ev) => setPerson(i, { newName: ev.target.value })}
                  aria-invalid={Boolean(e?.newName) || undefined}
                />
                {e?.newName ? (
                  <span className="form-error">{e.newName}</span>
                ) : (
                  <span className="month-settings__hint">
                    Se crea en Atrasos, en «Te deben», con su parte como lo que te debe.
                  </span>
                )}
              </div>
            )}
            <MoneyInput
              label="Su parte"
              value={p.share}
              onChange={(share) => setPerson(i, { share })}
              error={e?.share}
              disabled={locked}
            />
            {part && locked && (
              <div className="cover-person__repaid">
                <span className="chip chip--pagado">Te lo pagó · {part.repaidWhen}</span>
                {!readOnly && onUndoRepay && (
                  <button
                    className="button"
                    type="button"
                    onClick={() => onUndoRepay(part.paymentId)}
                  >
                    Deshacer
                  </button>
                )}
              </div>
            )}
            {part &&
              !locked &&
              !readOnly &&
              onRepayChanged &&
              (repaying === part.debtId ? (
                <RepayFields
                  cover={part.cover}
                  paymentId={part.paymentId}
                  debt={{ name }}
                  onDone={onRepayChanged}
                  onCancel={() => setRepaying(null)}
                />
              ) : (
                <button className="button" type="button" onClick={() => setRepaying(part.debtId)}>
                  Me lo ha pagado
                </button>
              ))}
          </div>
        );
      })}
      <button className="button" type="button" onClick={add}>
        + Añadir otra persona
      </button>
      {errors?.total && (
        <span className="form-error" role="alert">
          {errors.total}
        </span>
      )}
      {mine !== null && (
        <p className="cover-box__mine" role="status">
          Tu parte: <strong>{eur(mine)}</strong>
        </p>
      )}
    </>
  );
}
