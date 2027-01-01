import { useState } from 'react';
import type { Category, Debt, Recurring } from '../../domain';
import {
  debtOfJar,
  groupRecurringByCategory,
  jarSettingsText,
  movementAmountText,
  ymFromDate,
  ymLabel,
} from '../../domain';
import { RecurringForm } from './RecurringForm';

interface Props {
  categories: Category[];
  recurring: Recurring[];
  debts: Debt[];
  /** Saldo de cada hucha que lo tiene (spec 01 §7). */
  balances: ReadonlyMap<string, number>;
  /** Huchas cuyo saldo inicial es de una vuelta ya acabada y no cuenta. */
  pastInitial: ReadonlySet<string>;
  onChanged(): void;
  /** Recurrente cuyo formulario se abre al entrar (p. ej. desde un pago aplazado de Atrasos). */
  openId?: string | null;
  /** Se cierra el formulario abierto con `openId`. */
  onOpenClosed?(): void;
}

/** Lista de recurrentes agrupada por categoría, con alta y edición. */
export function RecurringSettings({
  categories,
  recurring,
  debts,
  balances,
  pastInitial,
  onChanged,
  openId,
  onOpenClosed,
}: Props) {
  const [form, setForm] = useState<{ item?: Recurring } | null>(() => {
    const item = openId ? recurring.find((r) => r.id === openId) : undefined;
    return item ? { item } : null;
  });
  const closeForm = () => {
    setForm(null);
    onOpenClosed?.();
  };
  const groups = groupRecurringByCategory(recurring, categories);
  const ym = ymFromDate();

  return (
    <>
      <p className="month-settings__hint">
        Los cambios se aplican a los meses que abras a partir de ahora.
      </p>
      {groups.length === 0 && <p className="placeholder">Aún no hay recurrentes.</p>}
      {groups.map((g) => (
        <div className="card settings-group" key={g.category.id}>
          <h3 className="settings-group__title">{g.category.name}</h3>
          <ul className="mov-list">
            {g.items.map((r) => (
              <li key={r.id}>
                <button
                  className={`settings-row${r.active ? '' : ' settings-row--off'}`}
                  type="button"
                  onClick={() => setForm({ item: r })}
                >
                  <span className="settings-row__name">
                    {r.concept}
                    {r.installments != null && r.start_ym != null && (
                      <span className="chip" title={`Cuota 1: ${ymLabel(r.start_ym)}`}>
                        hucha {r.installments} cuotas
                      </span>
                    )}
                    {r.installments != null && r.deferred && <span className="chip">aplazado</span>}
                    {r.installments != null && debtOfJar(debts, r.id) && (
                      <span className="chip">paga «{debtOfJar(debts, r.id)!.name}»</span>
                    )}
                    {r.installments != null && r.jar_group && (
                      <span className="chip chip--hucha">{r.jar_group}</span>
                    )}
                    {r.initial_status !== 'previsto' && (
                      <span className="chip chip--muted">nace {r.initial_status}</span>
                    )}
                    {!r.active && <span className="chip chip--muted">inactivo</span>}
                    {balances.has(r.id) && (
                      <span className="settings-row__saldo">
                        {jarSettingsText(r, balances.get(r.id)!, ym)}
                      </span>
                    )}
                  </span>
                  <span className={`mov__amount${r.amount < 0 ? ' mov__amount--in' : ''}`}>
                    {movementAmountText(r.amount)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <button
        className="button settings-add"
        type="button"
        disabled={categories.length === 0}
        onClick={() => setForm({})}
      >
        + Nuevo recurrente
      </button>

      {form && (
        <RecurringForm
          categories={categories}
          recurring={recurring}
          debt={form.item && debtOfJar(debts, form.item.id)}
          balance={form.item ? balances.get(form.item.id) : undefined}
          pastInitial={form.item !== undefined && pastInitial.has(form.item.id)}
          item={form.item}
          onClose={closeForm}
          onDone={() => {
            closeForm();
            onChanged();
          }}
        />
      )}
    </>
  );
}
