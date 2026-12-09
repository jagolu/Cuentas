import { useEffect, useState } from 'react';
import { MoneyInput } from '../../components/MoneyInput';
import type { MonthPreview } from '../../data/Repo';
import { useRepo } from '../../data/RepoContext';
import type { Category, Debt, DebtPayment, Month } from '../../domain';
import {
  amountText,
  eur,
  eurSigned,
  jarLinksInPlan,
  parseAmount,
  previewPlan,
  ymLabel,
} from '../../domain';

interface Props {
  ym: number;
  onOpened(month: Month): void;
}

interface Loaded {
  preview: MonthPreview;
  categories: Category[];
  /** Para el 🔗 de las cuotas de huchas que pagan una deuda (spec 07 §9.2). */
  debts: Debt[];
  debtPayments: DebtPayment[];
}

/** Tarjeta "Este mes aún no está abierto" con la vista previa y el botón "Abrir …". */
export function MonthPreviewCard({ ym, onOpened }: Props) {
  const repo = useRepo();
  const [data, setData] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      repo.previewNewMonth(ym),
      repo.listCategories(),
      repo.listDebts(),
      repo.listDebtPayments(),
    ])
      .then(([preview, categories, debts, debtPayments]) => {
        if (!cancelled) setData({ preview, categories, debts, debtPayments });
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [repo, ym]);

  if (loadError) {
    return (
      <div className="card">
        <p className="form-error" role="alert">
          No se pudo preparar la vista previa del mes.
        </p>
      </div>
    );
  }
  if (!data) {
    return (
      <p className="placeholder" role="status">
        Preparando la vista previa…
      </p>
    );
  }
  return <PreviewForm ym={ym} {...data} onOpened={onOpened} />;
}

function PreviewForm({ ym, preview, categories, debts, debtPayments, onOpened }: Props & Loaded) {
  const repo = useRepo();
  const { prev, plan } = preview;
  const [base, setBase] = useState(() => amountText(plan.month.base_income));
  const [savings, setSavings] = useState(() => amountText(plan.month.savings));
  const [carry, setCarry] = useState(() => amountText(plan.month.carry_over));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const values = {
    base_income: parseAmount(base),
    savings: parseAmount(savings),
    carry_over: parseAmount(carry),
  };
  const valid = Object.values(values).every(Number.isFinite);
  const p = previewPlan(plan, categories, valid ? values : {});
  const jarLinks = jarLinksInPlan(plan.movements, debts, debtPayments);

  async function handleOpen() {
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      onOpened(await repo.openMonth(ym, values));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo abrir el mes.');
      setBusy(false);
    }
  }

  return (
    <div className="card preview">
      <h2 className="card__title">Este mes aún no está abierto</h2>
      <p className="preview__note">
        {prev
          ? `El arrastre es el resto actual de ${ymLabel(prev.ym)}: ${eurSigned(plan.month.carry_over)}.`
          : 'No hay ningún mes anterior abierto: el arrastre empieza en 0.'}
      </p>

      <dl className="preview__list">
        <div className="preview__row">
          <dt>Recurrentes previstos</dt>
          <dd>
            {p.recurringCount} · {eur(p.recurringTotal)}
          </dd>
        </div>
        {jarLinks.map((l) => (
          <div className="preview__row" key={l.concept}>
            <dt>
              {l.concept} <span title={`Paga la deuda «${l.debtName}»`}>🔗 {l.debtName}</span>
            </dt>
            <dd>{eur(l.amount)}</dd>
          </div>
        ))}
        {p.debtCount > 0 && (
          <div className="preview__row">
            <dt>Abonos de deudas</dt>
            <dd>
              {p.debtCount} · {eur(p.debtTotal)}
            </dd>
          </div>
        )}
        <div className="preview__row">
          <dt>Fijos esperados</dt>
          <dd>{eur(p.expected.fijos)}</dd>
        </div>
        <div className="preview__row">
          <dt>Opcionales esperados</dt>
          <dd>{eur(p.expected.opcionales)}</dd>
        </div>
        <div className="preview__row preview__row--strong">
          <dt>Gasto esperado</dt>
          <dd>{eur(p.expectedSpend)}</dd>
        </div>
        <div className="preview__row">
          <dt>Ahorro</dt>
          <dd>{eur(p.expected.ahorro)}</dd>
        </div>
        <div className="preview__row">
          <dt>Arrastre</dt>
          <dd>{eurSigned(p.carryOver)}</dd>
        </div>
        <div className="preview__row preview__row--strong">
          <dt>Resto al abrir</dt>
          <dd className={p.restoAtOpen < 0 ? 'amount--neg' : 'amount--pos'}>
            {eur(p.restoAtOpen)}
          </dd>
        </div>
      </dl>

      <fieldset className="preview__fields" disabled={busy}>
        <legend className="field__label">Correcciones antes de abrir</legend>
        <MoneyInput
          label="Base"
          value={base}
          onChange={setBase}
          invalid={!Number.isFinite(values.base_income)}
        />
        <MoneyInput
          label="Ahorro"
          value={savings}
          onChange={setSavings}
          invalid={!Number.isFinite(values.savings)}
        />
        <MoneyInput
          label="Arrastre"
          value={carry}
          onChange={setCarry}
          invalid={!Number.isFinite(values.carry_over)}
        />
      </fieldset>

      {!valid && (
        <p className="form-error" role="alert">
          Revisa los importes: escribe, por ejemplo, 1.234,56.
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button
        className="button button--primary"
        type="button"
        onClick={handleOpen}
        disabled={busy || !valid}
      >
        {busy ? 'Abriendo…' : `Abrir ${ymLabel(ym)}`}
      </button>
    </div>
  );
}
