import { useId } from 'react';
import { MoneyInput } from '../../components/MoneyInput';
import type { PlanFormValues } from '../../domain';

interface MonthFieldProps {
  label: string;
  /** `<input type="month">`: "2026-12". */
  value: string;
  onChange(value: string): void;
  error?: string;
}

/** Campo de mes (YYYY-MM). */
export function MonthField({ label, value, onChange, error }: MonthFieldProps) {
  const id = useId();
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="field__input"
        type="month"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={Boolean(error) || undefined}
      />
      {error && <span className="form-error">{error}</span>}
    </div>
  );
}

interface PlanFieldsProps {
  values: PlanFormValues;
  onChange(values: PlanFormValues): void;
  errors: Partial<Record<keyof PlanFormValues, string>>;
}

/** Cuota al mes y mes de inicio de "Planificar cuotas". */
export function PlanFields({ values, onChange, errors }: PlanFieldsProps) {
  return (
    <div className="settings-fund">
      <MoneyInput
        label="Cuota al mes"
        value={values.installment}
        onChange={(installment) => onChange({ ...values, installment })}
        error={errors.installment}
      />
      <MonthField
        label="Primer mes"
        value={values.start_ym}
        onChange={(start_ym) => onChange({ ...values, start_ym })}
        error={errors.start_ym}
      />
    </div>
  );
}
