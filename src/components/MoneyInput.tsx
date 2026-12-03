import { useId } from 'react';
import type { Ref } from 'react';

interface Props {
  label: string;
  /** Texto tal cual lo escribe el usuario ("1.234,56"); se lee con `parseAmount`. */
  value: string;
  onChange(value: string): void;
  invalid?: boolean;
  /** Mensaje bajo el campo; también lo marca como inválido. */
  error?: string;
  /** Texto de ayuda bajo el campo. */
  hint?: string;
  disabled?: boolean;
  readOnly?: boolean;
  autoFocus?: boolean;
  inputRef?: Ref<HTMLInputElement>;
}

/** Campo de importe con teclado decimal. */
export function MoneyInput({
  label,
  value,
  onChange,
  invalid = false,
  error,
  hint,
  disabled = false,
  readOnly = false,
  autoFocus = false,
  inputRef,
}: Props) {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ');
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="field__input field__input--money"
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={invalid || Boolean(error) || undefined}
        aria-describedby={describedBy || undefined}
        disabled={disabled}
        readOnly={readOnly}
        autoFocus={autoFocus}
        ref={inputRef}
      />
      {error && (
        <span className="form-error" id={errorId}>
          {error}
        </span>
      )}
      {hint && (
        <span className="month-settings__hint" id={hintId}>
          {hint}
        </span>
      )}
    </div>
  );
}
