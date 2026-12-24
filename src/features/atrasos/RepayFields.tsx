import { useEffect, useId, useState } from 'react';
import { useRepo } from '../../data/RepoContext';
import type { Category, Debt, Month, Movement } from '../../domain';
import {
  defaultMovementDate,
  repayDefaultCategory,
  repayPreview,
  repayTarget,
  ymFromDate,
  ymLabel,
} from '../../domain';

interface Props {
  /** La compensación K («Carlos (su parte)»). */
  cover: Pick<Movement, 'month_id' | 'category_id' | 'amount' | 'date' | 'concept'>;
  /** Su abono A. */
  paymentId: string;
  debt: Pick<Debt, 'name'>;
  /** Se apuntó el pago: recargar. */
  onDone(): void;
  onCancel(): void;
}

/**
 * «Me lo ha pagado» (spec 07 §8.8): fecha del pago y, si cae en un mes posterior al del gasto, la
 * categoría donde se apuntan el ingreso y su ajuste. Debajo, lo que va a pasar o el error.
 */
export function RepayFields({ cover, paymentId, debt, onDone, onCancel }: Props) {
  const repo = useRepo();
  const ids = useId();
  const [months, setMonths] = useState<Month[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [date, setDate] = useState(() => defaultMovementDate(ymFromDate()));
  const [categoryId, setCategoryId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const coverCategory = cover.category_id;
  useEffect(() => {
    let cancelled = false;
    void Promise.all([repo.listMonths(), repo.listCategories()]).then(([ms, cs]) => {
      if (cancelled) return;
      setMonths(ms);
      setCategories(cs);
      setCategoryId(repayDefaultCategory({ category_id: coverCategory }, cs));
    });
    return () => {
      cancelled = true;
    };
  }, [repo, coverCategory]);

  const expenseMonth = months?.find((m) => m.id === cover.month_id);
  const where = expenseMonth ? repayTarget(date, expenseMonth, months ?? [], cover.date) : null;
  const later = where?.ok && where.target.kind === 'later' ? where.target.month : null;
  const options = categories.filter(
    (c) => (c.active || c.id === categoryId) && (c.month_id === null || c.month_id === later?.id),
  );

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await repo.repayCover(paymentId, date, later ? categoryId || null : null);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo apuntar el pago.');
      setBusy(false);
    }
  }

  return (
    <div className="repay" role="group" aria-label={`${debt.name} me lo ha pagado`}>
      <div className="field">
        <label className="field__label" htmlFor={`${ids}-date`}>
          Fecha del pago
        </label>
        <input
          id={`${ids}-date`}
          className="field__input"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          aria-invalid={(where !== null && !where.ok) || undefined}
        />
      </div>
      {later && (
        <div className="field">
          <label className="field__label" htmlFor={`${ids}-category`}>
            Categoría en {ymLabel(later.ym)}
          </label>
          <select
            id={`${ids}-category`}
            className="field__input"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
          >
            {!categoryId && <option value="">Elige una categoría</option>}
            {options.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {where &&
        (where.ok ? (
          <p className="month-settings__hint" role="status">
            {repayPreview(where.target, cover, debt, expenseMonth?.ym ?? 0, date)}
          </p>
        ) : (
          <span className="form-error">{where.error}</span>
        ))}
      {error && (
        <span className="form-error" role="alert">
          {error}
        </span>
      )}
      <div className="atrasos__actions">
        <button
          className="button button--primary"
          type="button"
          disabled={busy || !where?.ok || (later !== null && !categoryId)}
          onClick={() => void confirm()}
        >
          {busy ? 'Apuntando…' : 'Confirmar'}
        </button>
        <button className="button" type="button" disabled={busy} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
