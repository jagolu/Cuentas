import { useId, useState } from 'react';
import { Modal } from '../../components/Modal';
import { useRepo } from '../../data/RepoContext';
import type { Movement, RecurringById } from '../../domain';
import {
  PAY_GROUP_MAX,
  dayMonth,
  eur,
  movementAmountText,
  payGroupCandidates,
  payGroupChanges,
  payGroupNameError,
  payGroupNames,
  payGroupSelectionError,
  payGroupTotal,
  proposePayGroupName,
} from '../../domain';
import { StatusDot } from './MovementEntries';

interface Props {
  /** Movimientos de la categoría en el mes, en el orden de la lista. */
  movements: Movement[];
  recurring: RecurringById;
  /** Grupo que se edita; null para agrupar pagos sueltos. */
  group: { name: string; movements: Movement[] } | null;
  onClose(): void;
  onSaved(): void;
}

/**
 * Agrupar pagos de una categoría en una línea azul, o editar un grupo: nombre, qué pagos entran
 * y «Desagrupar». Solo es visual: no cambia importes ni estados.
 */
export function PayGroupForm({ movements, recurring, group, onClose, onSaved }: Props) {
  const repo = useRepo();
  const ids = useId();
  const [candidates] = useState(() =>
    payGroupCandidates(movements, recurring, group?.name ?? null),
  );
  const [taken] = useState(() => payGroupNames(movements, recurring, group?.name ?? null));
  const [selected, setSelected] = useState<ReadonlySet<string>>(
    () => new Set(group?.movements.map((m) => m.id) ?? []),
  );
  /** Nombre escrito a mano; mientras sea null se propone a partir de los pagos marcados. */
  const [typedName, setTypedName] = useState<string | null>(group?.name ?? null);
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chosen = candidates.filter((m) => selected.has(m.id));
  const name = typedName ?? proposePayGroupName(chosen.map((m) => m.concept));
  const nameError = attempted ? payGroupNameError(name, taken) : null;
  const selectionError = attempted ? payGroupSelectionError(chosen.length) : null;

  function toggle(id: string, on: boolean) {
    const next = new Set(selected);
    if (on) next.add(id);
    else next.delete(id);
    setSelected(next);
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.');
      setBusy(false);
    }
  }

  function save() {
    setAttempted(true);
    if (payGroupNameError(name, taken) || payGroupSelectionError(chosen.length)) return;
    const { set, clear } = payGroupChanges(
      candidates,
      chosen.map((m) => m.id),
    );
    void run(async () => {
      if (clear.length > 0) await repo.setPayGroup(clear, null);
      await repo.setPayGroup(set, name);
    });
  }

  function ungroup() {
    if (!group) return;
    void run(() =>
      repo.setPayGroup(
        group.movements.map((m) => m.id),
        null,
      ),
    );
  }

  return (
    <Modal title={group ? `Grupo «${group.name}»` : 'Agrupar pagos'} onClose={onClose}>
      <form
        className="mov-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <p className="pay-group__hint">
          Los pagos marcados se verán en una sola línea azul con la suma. Al tocarla se ven por
          separado. No cambia importes ni estados.
        </p>
        <fieldset className="mov-form__fields" disabled={busy}>
          <div className="field">
            <label className="field__label" htmlFor={`${ids}-name`}>
              Nombre del grupo
            </label>
            <input
              id={`${ids}-name`}
              className="field__input"
              type="text"
              maxLength={PAY_GROUP_MAX}
              autoComplete="off"
              value={name}
              placeholder="Se propone con los pagos marcados"
              onChange={(e) => setTypedName(e.target.value)}
              aria-invalid={Boolean(nameError) || undefined}
              aria-describedby={nameError ? `${ids}-name-error` : undefined}
            />
            {nameError && (
              <span className="form-error" id={`${ids}-name-error`}>
                {nameError}
              </span>
            )}
          </div>
          <fieldset
            className="field pay-group__pick"
            aria-describedby={selectionError ? `${ids}-sel` : undefined}
          >
            <legend className="field__label">Pagos</legend>
            <ul className="pay-group__list">
              {candidates.map((m) => (
                <li key={m.id}>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={selected.has(m.id)}
                      onChange={(e) => toggle(m.id, e.target.checked)}
                    />
                    <span>
                      <StatusDot status={m.status} />
                      <span className="pay-group__concept">{m.concept}</span>
                      <span className="mov__date">{dayMonth(m.date)}</span>
                      <span className="mov__amount">{movementAmountText(m.amount)}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            {selectionError && (
              <span className="form-error" id={`${ids}-sel`}>
                {selectionError}
              </span>
            )}
          </fieldset>
        </fieldset>
        <p className="pay-group__total" aria-live="polite">
          {chosen.length} {chosen.length === 1 ? 'pago' : 'pagos'} ·{' '}
          <strong>{eur(payGroupTotal(chosen))}</strong>
        </p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="mov-form__actions jar-pay__actions">
          <button className="button button--primary" type="submit" disabled={busy}>
            {busy ? 'Guardando…' : group ? 'Guardar' : 'Agrupar'}
          </button>
          {group && (
            <button
              className="button button--danger-outline"
              type="button"
              disabled={busy}
              onClick={ungroup}
            >
              Desagrupar
            </button>
          )}
          <button className="button" type="button" disabled={busy} onClick={onClose}>
            Cancelar
          </button>
        </div>
      </form>
    </Modal>
  );
}
