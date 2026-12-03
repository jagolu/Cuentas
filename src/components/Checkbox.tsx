interface Props {
  label: string;
  checked: boolean;
  onChange(checked: boolean): void;
  hint?: string;
}

/** Casilla con la etiqueta entera como zona táctil (≥ 44 px). */
export function Checkbox({ label, checked, onChange, hint }: Props) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {label}
        {hint && <span className="check__hint">{hint}</span>}
      </span>
    </label>
  );
}
