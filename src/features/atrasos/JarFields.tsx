import { useEffect, useId, useState } from 'react';
import { useRepo } from '../../data/RepoContext';
import type {
  Debt,
  DebtPayment,
  JarLinkFormValues,
  JarLinkPlan,
  Month,
  Movement,
  Recurring,
} from '../../domain';
import { eur, monthInputToYm, planJarLink, ymLabel } from '../../domain';
import { MonthField } from './fields';

/** Cuotas de una hucha en todos los meses (para la vista previa del enlace). */
export function useJarMovements(recurringId: string): Movement[] | null {
  const repo = useRepo();
  const [loaded, setLoaded] = useState<{ id: string; movements: Movement[] } | null>(null);
  useEffect(() => {
    if (!recurringId) return;
    let cancelled = false;
    repo
      .listRecurringMovements(recurringId)
      .then((movements) => {
        if (!cancelled) setLoaded({ id: recurringId, movements });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ id: recurringId, movements: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [repo, recurringId]);
  return loaded?.id === recurringId ? loaded.movements : null;
}

/** Plan del enlace para la vista previa, o `null` si falta algo. */
export function useJarPlan(
  values: JarLinkFormValues,
  options: readonly Recurring[],
  debt: Pick<Debt, 'id' | 'total'>,
  payments: readonly DebtPayment[],
  months: readonly Month[],
): JarLinkPlan | null {
  const movements = useJarMovements(values.recurring_id);
  const jar = options.find((r) => r.id === values.recurring_id);
  const firstYm = monthInputToYm(values.first_ym);
  if (!jar || firstYm === null || movements === null) return null;
  let n = 0;
  return planJarLink({
    debt,
    payments,
    jar,
    movements,
    months,
    firstYm,
    newId: () => `preview-${++n}`,
  });
}

interface FieldsProps {
  values: JarLinkFormValues;
  onChange(values: JarLinkFormValues): void;
  errors: Partial<Record<keyof JarLinkFormValues, string>>;
  /** Huchas que se pueden elegir (`domain/jarOptions`). */
  options: readonly Recurring[];
}

/** Hucha y "Primera cuota que cuenta" (spec 07 §9.1). */
export function JarFields({ values, onChange, errors, options }: FieldsProps) {
  const id = useId();
  return (
    <div className="settings-fund">
      <div className="field">
        <label className="field__label" htmlFor={id}>
          Hucha
        </label>
        <select
          id={id}
          className="field__input"
          value={values.recurring_id}
          onChange={(e) => onChange({ ...values, recurring_id: e.target.value })}
          aria-invalid={Boolean(errors.recurring_id) || undefined}
        >
          <option value="">{options.length === 0 ? 'No hay huchas libres' : 'Elige…'}</option>
          {options.map((r) => (
            <option key={r.id} value={r.id}>
              {r.concept} · {eur(r.amount)}/mes
            </option>
          ))}
        </select>
        {errors.recurring_id && <span className="form-error">{errors.recurring_id}</span>}
      </div>
      <MonthField
        label="Primera cuota que cuenta"
        value={values.first_ym}
        onChange={(first_ym) => onChange({ ...values, first_ym })}
        error={errors.first_ym}
      />
    </div>
  );
}

interface PreviewProps {
  plan: JarLinkPlan;
  /** Abonos actuales (para enseñar los que se borran). */
  payments: readonly DebtPayment[];
}

/** Vista previa: abonos que se borran, abonos nuevos (mes, importe, estado) y el aviso de §3. */
export function JarPlanPreview({ plan, payments }: PreviewProps) {
  const deleted = payments.filter((p) => plan.deletedPaymentIds.includes(p.id));
  const linked = new Set(plan.links.map((l) => l.payment_id));
  return (
    <div className="jar-preview">
      {deleted.length > 0 && (
        <p className="month-settings__hint">
          Se borran{' '}
          {deleted.length === 1 ? '1 abono pendiente' : `${deleted.length} abonos pendientes`}
          {plan.deletedMovementIds.length > 0 &&
            ` y ${plan.deletedMovementIds.length === 1 ? 'su previsto' : 'sus previstos'} en el Mes`}
          : {deleted.map((p) => `${ymLabel(p.ym)} ${eur(p.amount)}`).join(' · ')}.
        </p>
      )}
      {plan.created.length === 0 ? (
        <p className="month-settings__hint">No queda nada por pagar: no se crean abonos.</p>
      ) : (
        <dl className="preview__list" aria-label="Abonos nuevos">
          {plan.created.map((p) => (
            <div className="preview__row" key={p.id}>
              <dt className="atrasos__month">
                {ymLabel(p.ym)}{' '}
                <span
                  className={`chip ${p.status === 'pagado' ? 'chip--pagado' : 'chip--previsto'}`}
                >
                  {p.status}
                </span>
                {linked.has(p.id) && (
                  <span title="Enlazado a la cuota del mes" aria-label="con movimiento">
                    {' '}
                    🔗
                  </span>
                )}
              </dt>
              <dd>{eur(p.amount)}</dd>
            </div>
          ))}
        </dl>
      )}
      {plan.unplanned !== 0 && (
        <p className="summary__warn" role="status">
          {plan.unplanned > 0
            ? `Faltan ${eur(plan.unplanned)} por planificar`
            : `Sobran ${eur(-plan.unplanned)} planificados`}
        </p>
      )}
    </div>
  );
}
