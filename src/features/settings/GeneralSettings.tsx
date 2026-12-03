import { useState } from 'react';
import { MoneyInput } from '../../components/MoneyInput';
import { useRepo } from '../../data/RepoContext';
import type { GeneralFormValues, Settings } from '../../domain';
import { generalToForm, parseGeneralSettings } from '../../domain';

interface Props {
  settings: Settings;
  onSaved(): void;
}

/** Base y ahorro por defecto: se usan al abrir meses nuevos. */
export function GeneralSettings({ settings, onSaved }: Props) {
  const repo = useRepo();
  const [values, setValues] = useState<GeneralFormValues>(() => generalToForm(settings));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const result = parseGeneralSettings(values);
  const errors = result.ok ? {} : result.errors;
  const changed =
    result.ok &&
    (result.value.base_income !== settings.base_income ||
      result.value.savings_default !== settings.savings_default);

  const set = (key: keyof GeneralFormValues) => (v: string) => {
    setSaved(false);
    setValues((prev) => ({ ...prev, [key]: v }));
  };

  async function save() {
    if (!result.ok || !changed) return;
    setBusy(true);
    setError(null);
    try {
      await repo.saveSettings(result.value);
      setSaved(true);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="card settings-general"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <fieldset className="settings-general__fields" disabled={busy}>
        <MoneyInput
          label="Base"
          value={values.base_income}
          onChange={set('base_income')}
          error={errors.base_income}
        />
        <MoneyInput
          label="Ahorro por defecto"
          value={values.savings_default}
          onChange={set('savings_default')}
          error={errors.savings_default}
        />
      </fieldset>
      <p className="month-settings__hint">Se aplican a los meses que abras a partir de ahora.</p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="settings-general__actions">
        <button className="button button--primary" type="submit" disabled={busy || !changed}>
          {busy ? 'Guardando…' : 'Guardar'}
        </button>
        {saved && !changed && <span role="status">Guardado ✓</span>}
      </div>
    </form>
  );
}
