import { useId, useState } from 'react';
import { Checkbox } from '../../components/Checkbox';
import { Modal } from '../../components/Modal';
import { MoneyInput } from '../../components/MoneyInput';
import { Segmented } from '../../components/Segmented';
import { useRepo } from '../../data/RepoContext';
import type { Category, Debt, MovementStatus, Recurring, RecurringFormValues } from '../../domain';
import {
  emptyRecurringForm,
  jarBalanceText,
  jarGroupSuggestions,
  nextSort,
  parseAmount,
  parseRecurringForm,
  rebaseJarBalance,
  recurringToForm,
  ymFromDate,
} from '../../domain';

interface Props {
  categories: Category[];
  recurring: Recurring[];
  /** Si viene, se edita; si no, se crea. */
  item?: Recurring;
  /** Deuda que paga esta hucha (spec 07 §9), si la hay. */
  debt?: Debt;
  /** Saldo guardado de la hucha (spec 01 §7); sin él, no tiene saldo o es nueva. */
  balance?: number;
  /** El saldo inicial es de una vuelta ya acabada: no cuenta en el saldo. */
  pastInitial?: boolean;
  onDone(): void;
  onClose(): void;
}

const STATUSES = [
  { value: 'previsto', label: 'Previsto' },
  { value: 'cobrado', label: 'Cobrado' },
  { value: 'interno', label: 'Interno' },
] as const;

/** Crear o editar un recurrente (spec 03), con la opción de hucha o anualidad. */
export function RecurringForm({
  categories,
  recurring,
  item,
  debt,
  balance,
  pastInitial = false,
  onDone,
  onClose,
}: Props) {
  const repo = useRepo();
  const ids = useId();
  const [values, setValues] = useState<RecurringFormValues>(() => {
    const ym = ymFromDate();
    if (item) return recurringToForm(item, ym);
    return emptyRecurringForm(categories.find((c) => c.active)?.id ?? '', ym);
  });
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const result = parseRecurringForm(values);
  const errors = attempted && !result.ok ? result.errors : {};
  const set = <K extends keyof RecurringFormValues>(key: K, v: RecurringFormValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: v }));

  // Saldo con el saldo inicial que se está escribiendo (si es válido y cuenta); si no, el guardado.
  const typedInitial = values.initial_balance.trim() ? parseAmount(values.initial_balance) : 0;
  const shownBalance =
    balance === undefined || pastInitial
      ? balance
      : Number.isFinite(typedInitial) && typedInitial >= 0
        ? rebaseJarBalance(balance, item?.initial_balance ?? 0, typedInitial)
        : balance;

  const options = categories.filter((c) => c.active || c.id === item?.category_id);
  const groups = [
    { label: 'Fijos', items: options.filter((c) => c.grp === 'fijo') },
    { label: 'Opcionales', items: options.filter((c) => c.grp === 'opcional') },
  ];

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo completar la acción.');
      setBusy(false);
    }
  }

  function submit() {
    setAttempted(true);
    if (!result.ok) return;
    const value = result.value;
    void run(() =>
      repo.saveRecurring({ id: item?.id, sort: item?.sort ?? nextSort(recurring), ...value }),
    );
  }

  return (
    <Modal title={item ? 'Editar recurrente' : 'Nuevo recurrente'} onClose={onClose}>
      <form
        className="mov-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <fieldset className="mov-form__fields" disabled={busy}>
          <div className="field">
            <label className="field__label" htmlFor={`${ids}-concept`}>
              Concepto
            </label>
            <input
              id={`${ids}-concept`}
              className="field__input"
              type="text"
              autoComplete="off"
              value={values.concept}
              onChange={(e) => set('concept', e.target.value)}
              aria-invalid={Boolean(errors.concept) || undefined}
            />
            {errors.concept && <span className="form-error">{errors.concept}</span>}
          </div>

          <div className="field">
            <label className="field__label" htmlFor={`${ids}-category`}>
              Categoría
            </label>
            <select
              id={`${ids}-category`}
              className="field__input"
              value={values.category_id}
              onChange={(e) => set('category_id', e.target.value)}
              aria-invalid={Boolean(errors.category_id) || undefined}
            >
              {!values.category_id && <option value="">Elige una categoría</option>}
              {groups.map(
                (g) =>
                  g.items.length > 0 && (
                    <optgroup key={g.label} label={g.label}>
                      {g.items.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                          {c.active ? '' : ' (inactiva)'}
                        </option>
                      ))}
                    </optgroup>
                  ),
              )}
            </select>
            {errors.category_id && <span className="form-error">{errors.category_id}</span>}
          </div>

          <MoneyInput
            label="Importe (negativo si es un ingreso)"
            value={values.amount}
            onChange={(v) => set('amount', v)}
            error={errors.amount}
          />

          <Checkbox
            label="Es hucha o anualidad"
            hint="Se apunta como «Concepto (k/N)» y la cuenta vuelve a empezar cada N meses."
            checked={values.isFund}
            onChange={(v) => set('isFund', v)}
          />
          {values.isFund && (
            <div className="settings-fund">
              <div className="field">
                <label className="field__label" htmlFor={`${ids}-n`}>
                  N.º de cuotas
                </label>
                <input
                  id={`${ids}-n`}
                  className="field__input"
                  type="text"
                  inputMode="numeric"
                  value={values.installments}
                  onChange={(e) => set('installments', e.target.value)}
                  aria-invalid={Boolean(errors.installments) || undefined}
                />
                {errors.installments && <span className="form-error">{errors.installments}</span>}
              </div>
              <div className="field">
                <label className="field__label" htmlFor={`${ids}-start`}>
                  Mes de la cuota 1
                </label>
                <input
                  id={`${ids}-start`}
                  className="field__input"
                  type="month"
                  value={values.start_ym}
                  onChange={(e) => set('start_ym', e.target.value)}
                  aria-invalid={Boolean(errors.start_ym) || undefined}
                />
                {errors.start_ym && <span className="form-error">{errors.start_ym}</span>}
              </div>
              <div className="field">
                <label className="field__label" htmlFor={`${ids}-jar`}>
                  Superhucha (opcional)
                </label>
                <input
                  id={`${ids}-jar`}
                  className="field__input"
                  type="text"
                  list={`${ids}-jars`}
                  autoComplete="off"
                  placeholder="p. ej. Mascotas"
                  value={values.jar_group}
                  onChange={(e) => set('jar_group', e.target.value)}
                />
                <datalist id={`${ids}-jars`}>
                  {jarGroupSuggestions(recurring).map((g) => (
                    <option key={g} value={g} />
                  ))}
                </datalist>
              </div>
              <Checkbox
                label="Pago aplazado (ya lo pagué)"
                hint={
                  debt
                    ? 'No mientras pague una deuda: quítala antes en Atrasos.'
                    : 'Ya lo pagaste entero y te lo devuelves en cuotas. Lo que falta sale en Atrasos.'
                }
                checked={values.deferred}
                disabled={Boolean(debt)}
                onChange={(v) => set('deferred', v)}
              />
              {debt && (
                <p className="month-settings__hint" role="status">
                  Paga la deuda «{debt.name}».
                </p>
              )}
              {!values.deferred && !debt && (
                <div className="settings-fund__wide">
                  <MoneyInput
                    label="Saldo inicial"
                    value={pastInitial ? '0' : values.initial_balance}
                    readOnly={pastInitial}
                    onChange={(v) => set('initial_balance', v)}
                    error={errors.initial_balance}
                    hint={
                      pastInitial
                        ? 'Empezó otra vuelta: el saldo inicial vuelve a 0. Para sumar dinero de más, enlaza un gasto a la hucha.'
                        : 'Lo que ya llevabas ahorrado antes de apuntar sus cuotas aquí. Cuenta en esa vuelta.'
                    }
                  />
                  {shownBalance !== undefined && (
                    <p className="month-settings__hint" role="status">
                      {jarBalanceText(shownBalance)}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="field">
            <span className="field__label">Nace como</span>
            <Segmented<MovementStatus>
              label="Nace como"
              options={STATUSES}
              value={values.initial_status}
              onChange={(v) => set('initial_status', v)}
            />
            <span className="month-settings__hint">
              Estado del movimiento al abrir cada mes. «Interno» (azul) es un cálculo interno que no
              aparece en el banco.
            </span>
          </div>

          <Checkbox label="Activo" checked={values.active} onChange={(v) => set('active', v)} />
        </fieldset>

        <p className="month-settings__hint">
          Los cambios se aplican a los meses que abras a partir de ahora.
        </p>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="mov-form__actions">
          <button className="button button--primary" type="submit" disabled={busy}>
            {busy ? 'Guardando…' : 'Guardar'}
          </button>
        </div>

        {item && (
          <div className="mov-form__extra">
            {confirmDelete ? (
              <div className="mov-form__confirm" role="alert">
                <span>
                  ¿Borrar «{item.concept}»? Los movimientos ya apuntados se quedan como están.
                  {debt && ` La deuda «${debt.name}» deja de pagarse con esta hucha.`}
                </span>
                <button
                  className="button button--danger"
                  type="button"
                  disabled={busy}
                  onClick={() => void run(() => repo.deleteRecurring(item.id))}
                >
                  Sí, borrar
                </button>
                <button
                  className="button"
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                className="button button--danger-outline"
                type="button"
                disabled={busy}
                onClick={() => setConfirmDelete(true)}
              >
                Borrar
              </button>
            )}
          </div>
        )}
      </form>
    </Modal>
  );
}
