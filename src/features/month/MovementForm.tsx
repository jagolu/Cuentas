import { useEffect, useId, useRef, useState } from 'react';
import { Checkbox } from '../../components/Checkbox';
import { Modal } from '../../components/Modal';
import { MoneyInput } from '../../components/MoneyInput';
import { Segmented } from '../../components/Segmented';
import { saveMovementWithLinks } from '../../data/linkActions';
import { useRepo } from '../../data/RepoContext';
import type {
  Category,
  CoverFormValues,
  CoverInput,
  CoverTarget,
  Debt,
  DebtPayment,
  LinkFormValues,
  Month,
  Movement,
  MovementFormValues,
  MovementKind,
  MovementStatus,
  PaymentLink,
  Recurring,
} from '../../domain';
import {
  amountForKindChange,
  amountText,
  dateForStatusChange,
  NEW_COVER_DEBT,
  canCover,
  canLinkPayment,
  coverDebtOptions,
  coverOf,
  coverShare,
  eur,
  parseAmount,
  parseCoverForm,
  defaultMovementDate,
  emptyMovementForm,
  hasLinkOptions,
  jarGroupOf,
  kindForAmountChange,
  linkOptions,
  linkPreview,
  linkValue,
  monthDateRange,
  movementToForm,
  parseLinkForm,
  parseLinkValue,
  parseMovementForm,
  savedLinkOf,
  selectableStatuses,
  ymFromDate,
} from '../../domain';
import { useOfferReplan } from '../atrasos/ReplanProvider';
import { readLastCategory, rememberLastCategory } from './lastCategory';

interface Props {
  month: Month;
  /** Categorías visibles del mes (activas + inactivas con datos). */
  categories: Category[];
  /** Si viene, se edita; si no, se crea. */
  movement?: Movement;
  /** Categoría preseleccionada ("+ Añadir aquí"). */
  presetCategoryId?: string;
  concepts: string[];
  checkpointId: string | null;
  /** Movimientos del mes: de ahí sale la compensación de un gasto pagado por otra persona. */
  movements: Movement[];
  /** Recurrentes por id: qué es hucha y a qué huchas se puede aportar (spec 07 §11). */
  recurring: ReadonlyMap<string, Recurring>;
  /** Para "Lo pagué por otra persona" (spec 07 §8) y "Es un pago de Atrasos" (§11). */
  debts: Debt[];
  debtPayments: DebtPayment[];
  /** Abonos que ya tienen movimiento en algún mes: no se pueden volver a enlazar. */
  linkedPaymentIds: string[];
  /** Marca (id) o quita (null) el primer gasto imputado del mes. */
  onSetFirst(id: string | null): Promise<void>;
  /** Se guardó, borró o marcó algo: recargar y cerrar. */
  onDone(): void;
  onClose(): void;
}

const KINDS = [
  { value: 'gasto', label: 'Gasto' },
  { value: 'ingreso', label: 'Ingreso' },
] as const;

const STATUSES = [
  { value: 'cobrado', label: 'Cobrado' },
  { value: 'previsto', label: 'Previsto' },
  { value: 'interno', label: 'Interno' },
] as const;

function initialCategory(categories: Category[], preset?: string): string {
  const active = categories.filter((c) => c.active);
  const last = readLastCategory();
  if (preset) return preset;
  if (last && active.some((c) => c.id === last)) return last;
  return active[0]?.id ?? '';
}

/** Formulario de movimiento en un modal (spec 03). */
export function MovementForm({
  month,
  categories,
  movement,
  presetCategoryId,
  concepts,
  checkpointId,
  movements,
  recurring,
  debts,
  debtPayments,
  linkedPaymentIds,
  onSetFirst,
  onDone,
  onClose,
}: Props) {
  const repo = useRepo();
  const offerReplan = useOfferReplan();
  const ids = useId();
  const amountRef = useRef<HTMLInputElement>(null);
  const [values, setValues] = useState<MovementFormValues>(() =>
    movement
      ? movementToForm(movement)
      : emptyMovementForm(
          initialCategory(categories, presetCategoryId),
          defaultMovementDate(month.ym),
        ),
  );
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Pago por otra persona: compensación guardada (si la tiene) y lo que hay en el bloque.
  const savedCover = movement ? coverOf(movements, movement.id) : undefined;
  const savedDebtId = debtPayments.find((p) => p.id === savedCover?.debt_payment_id)?.debt_id ?? '';
  const saved: CoverInput | null = savedCover
    ? { debt_id: savedDebtId, amount: coverShare(savedCover) }
    : null;
  const [cover, setCover] = useState<CoverFormValues>(() => ({
    on: saved !== null,
    debtId: saved?.debt_id ?? '',
    newName: '',
    share: saved ? amountText(saved.amount) : '',
  }));
  const debtOptions = coverDebtOptions(debts);
  const savedDebt = debts.find((d) => d.id === saved?.debt_id);

  // Pago ya hecho (spec 07 §11): abono o hucha que paga, guardado y en el bloque.
  const savedLink: PaymentLink | null = movement ? savedLinkOf(movement, recurring) : null;
  const [link, setLink] = useState<LinkFormValues>(() => ({
    on: savedLink !== null,
    value: savedLink ? linkValue(savedLink) : '',
  }));

  const editing = Boolean(movement);
  const readOnly = month.closed;

  // Foco en el importe al crear. Va en un efecto porque `showModal()` (efecto del Modal, que
  // corre antes que este) mueve el foco al primer elemento del diálogo.
  useEffect(() => {
    if (!editing) amountRef.current?.focus();
  }, [editing]);
  const result = parseMovementForm(values, month.ym);
  const errors = attempted && !result.ok ? result.errors : {};
  const signedAmount = result.ok
    ? result.value.amount
    : (values.kind === 'ingreso' ? -1 : 1) * Math.abs(parseAmount(values.amount));
  const coverResult = parseCoverForm(cover, signedAmount, saved?.amount ?? null, debts);
  const coverErrors = attempted && !coverResult.ok ? coverResult.errors : {};
  const linkOpts = linkOptions(
    values.kind,
    debts,
    debtPayments,
    linkedPaymentIds,
    [...recurring.values()],
    ymFromDate(),
    savedLink,
  );
  const linkResult = parseLinkForm(
    link,
    values.kind,
    values.status,
    savedLink,
    debts,
    debtPayments,
  );
  const linkError = attempted && !linkResult.ok ? linkResult.error : undefined;
  const linkNote = link.on
    ? linkPreview(parseLinkValue(link.value), signedAmount, debts, debtPayments)
    : null;
  // Los dos bloques se excluyen: con uno marcado (o guardado), el otro no sale.
  // El de otra persona sale en gastos que se pueden enlazar, o si ya estaba enlazado (para quitarlo).
  const showCover =
    saved !== null ||
    (savedLink === null &&
      !link.on &&
      values.kind === 'gasto' &&
      (!movement || canCover(movement, recurring)));
  // El de Atrasos, en pagos cobrados o internos (o si ya está marcado, para ver el error).
  const showLink =
    savedLink !== null ||
    (!cover.on &&
      canLinkPayment(movement, recurring, saved !== null) &&
      (values.status !== 'previsto' || link.on));
  const { min, max } = monthDateRange(month.ym);
  const set = <K extends keyof MovementFormValues>(key: K, v: MovementFormValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: v }));

  // Nuevas: solo activas. Al editar se mantiene la del movimiento aunque esté inactiva.
  const options = categories.filter((c) => c.active || c.id === movement?.category_id);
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

  function handleSubmit() {
    setAttempted(true);
    // Si el bloque no se ve (p. ej. un ingreso nuevo), no cuenta lo que se marcó en él.
    if (!result.ok || (showCover && !coverResult.ok) || (showLink && !linkResult.ok) || readOnly) {
      return;
    }
    const value = result.value;
    const nextCover: CoverTarget | null = showCover && coverResult.ok ? coverResult.value : null;
    const nextLink: PaymentLink | null = showLink && linkResult.ok ? linkResult.value : null;
    void run(async () => {
      const id = await saveMovementWithLinks(
        repo,
        {
          id: movement?.id,
          month_id: month.id,
          recurring_id: movement?.recurring_id ?? null,
          ...value,
        },
        { next: nextCover, saved },
        { next: nextLink, saved: savedLink },
      );
      if (!editing) rememberLastCategory(value.category_id);
      // Si es un abono que se pagó de menos, se ofrece replanificar.
      void offerReplan(id).catch(() => {});
    });
  }

  function toggleCover(on: boolean) {
    setCover((prev) => {
      // Al marcar, su parte es por defecto el gasto entero.
      const amount = Math.abs(parseAmount(values.amount));
      const share = prev.share || (Number.isFinite(amount) && amount > 0 ? amountText(amount) : '');
      // Una sola deuda abierta: esa. Ninguna: directamente "+ Nueva persona…".
      const total = debtOptions.open.length + debtOptions.closed.length;
      const only =
        total === 0
          ? NEW_COVER_DEBT
          : debtOptions.open.length === 1
            ? (debtOptions.open[0]?.id ?? '')
            : '';
      return { ...prev, on, share, debtId: prev.debtId || only };
    });
  }

  function toggleLink(on: boolean) {
    setLink((prev) => {
      // Si solo hay una opción, sale elegida.
      const all = [...linkOpts.debts.flatMap((g) => g.options), ...linkOpts.jars];
      const only = all.length === 1 ? (all[0]?.value ?? '') : '';
      return { on, value: prev.value || only };
    });
  }

  /** Al pasar de previsto a cobrado, la fecha pasa a hoy (si hoy cae en el mes). */
  function changeStatus(status: MovementStatus) {
    setValues((prev) => ({
      ...prev,
      status,
      date: dateForStatusChange(prev.status, status, prev.date),
    }));
  }

  function markCharged() {
    changeStatus('cobrado');
    amountRef.current?.focus();
    amountRef.current?.select();
  }

  // Una hucha de una superhucha solo se paga desde la raíz («Pagar» en Mes, «Cobrado» en Banco).
  const jarGroup = movement ? jarGroupOf(movement, recurring) : null;
  const allowed = selectableStatuses(movement, recurring);
  const statusOptions = STATUSES.filter((o) => allowed.includes(o.value));

  const isCheckpoint = movement !== undefined && movement.id === checkpointId;
  const isFirst = movement !== undefined && movement.id === month.first_movement_id;

  return (
    <Modal title={editing ? 'Editar movimiento' : 'Nuevo movimiento'} onClose={onClose}>
      <form
        className="mov-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          handleSubmit();
        }}
      >
        <fieldset className="mov-form__fields" disabled={busy || readOnly}>
          <div className="mov-form__amount">
            <MoneyInput
              label="Importe"
              value={values.amount}
              onChange={(amount) =>
                setValues((prev) => ({
                  ...prev,
                  amount,
                  kind: kindForAmountChange(prev.amount, amount, prev.kind),
                }))
              }
              error={errors.amount}
              inputRef={amountRef}
            />
            <Segmented<MovementKind>
              label="Tipo"
              options={KINDS}
              value={values.kind}
              onChange={(kind) =>
                setValues((prev) => ({
                  ...prev,
                  kind,
                  amount: amountForKindChange(prev.amount, kind),
                }))
              }
            />
          </div>

          <div className="field">
            <label className="field__label" htmlFor={`${ids}-concept`}>
              Concepto
            </label>
            <input
              id={`${ids}-concept`}
              className="field__input"
              type="text"
              list={`${ids}-concepts`}
              autoComplete="off"
              value={values.concept}
              onChange={(e) => set('concept', e.target.value)}
              aria-invalid={Boolean(errors.concept) || undefined}
            />
            <datalist id={`${ids}-concepts`}>
              {concepts.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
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

          <div className="field">
            <label className="field__label" htmlFor={`${ids}-date`}>
              Fecha
            </label>
            <input
              id={`${ids}-date`}
              className="field__input"
              type="date"
              min={min}
              max={max}
              value={values.date}
              onChange={(e) => set('date', e.target.value)}
              aria-invalid={Boolean(errors.date) || undefined}
            />
            {errors.date && <span className="form-error">{errors.date}</span>}
          </div>

          <div className="field">
            <span className="field__label">Estado</span>
            <Segmented<MovementStatus>
              label="Estado"
              options={statusOptions}
              value={values.status}
              onChange={changeStatus}
            />
            {jarGroup && (
              <span className="month-settings__hint">
                Es de la superhucha «{jarGroup}»: se paga entera desde su línea («Pagar» en el Mes o
                «Cobrado» en Banco).
                {movement?.status !== 'previsto' && ' Desde aquí solo puede volver a Previsto.'}
              </span>
            )}
            {values.status === 'interno' && (
              <span className="month-settings__hint">
                No pasa por el banco (ajustes, huchas internas). Cuenta como gastado.
              </span>
            )}
          </div>

          {showCover && (
            <div className="cover-box">
              <Checkbox
                label="Lo pagué por otra persona"
                hint="Su parte no cuenta como gasto tuyo y se suma a lo que te debe."
                checked={cover.on}
                onChange={toggleCover}
              />
              {cover.on && (
                <>
                  <div className="field">
                    <label className="field__label" htmlFor={`${ids}-cover-debt`}>
                      Quién
                    </label>
                    <select
                      id={`${ids}-cover-debt`}
                      className="field__input"
                      value={cover.debtId}
                      onChange={(e) => setCover((prev) => ({ ...prev, debtId: e.target.value }))}
                      aria-invalid={Boolean(coverErrors.debt) || undefined}
                    >
                      {!cover.debtId && <option value="">Elige quién te lo debe</option>}
                      {debtOptions.open.length > 0 && (
                        <optgroup label="Te deben">
                          {debtOptions.open.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {debtOptions.closed.length > 0 && (
                        <optgroup label="Saldadas (se reabre)">
                          {debtOptions.closed.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      <option value={NEW_COVER_DEBT}>+ Nueva persona…</option>
                    </select>
                    {coverErrors.debt && <span className="form-error">{coverErrors.debt}</span>}
                  </div>
                  {cover.debtId === NEW_COVER_DEBT && (
                    <div className="field">
                      <label className="field__label" htmlFor={`${ids}-cover-name`}>
                        Nombre
                      </label>
                      <input
                        id={`${ids}-cover-name`}
                        className="field__input"
                        type="text"
                        autoComplete="off"
                        value={cover.newName}
                        onChange={(e) => setCover((prev) => ({ ...prev, newName: e.target.value }))}
                        aria-invalid={Boolean(coverErrors.newName) || undefined}
                      />
                      {coverErrors.newName ? (
                        <span className="form-error">{coverErrors.newName}</span>
                      ) : (
                        <span className="month-settings__hint">
                          Se crea en Atrasos, en «Te deben», con su parte como lo que te debe.
                        </span>
                      )}
                    </div>
                  )}
                  <MoneyInput
                    label="Su parte"
                    value={cover.share}
                    onChange={(share) => setCover((prev) => ({ ...prev, share }))}
                    error={coverErrors.share}
                  />
                </>
              )}
              {!cover.on && saved && (
                <p className="summary__warn" role="status">
                  Al guardar se quitará la parte de {savedDebt?.name ?? 'esa persona'} (
                  {eur(saved.amount)}) de lo que te debe.
                </p>
              )}
            </div>
          )}

          {showLink && (
            <div className="cover-box">
              <Checkbox
                label={
                  values.kind === 'gasto'
                    ? 'Es un pago de Atrasos o de una hucha'
                    : 'Es un cobro de Atrasos'
                }
                hint={
                  hasLinkOptions(linkOpts)
                    ? values.kind === 'gasto'
                      ? 'Paga un abono pendiente de lo que debes, o es una aportación extra a una hucha.'
                      : 'Cobra un abono pendiente de alguien que te debe.'
                    : 'No hay abonos pendientes ni huchas para enlazar.'
                }
                checked={link.on}
                disabled={!link.on && !hasLinkOptions(linkOpts)}
                onChange={toggleLink}
              />
              {link.on && (
                <div className="field">
                  <label className="field__label" htmlFor={`${ids}-link`}>
                    Qué paga
                  </label>
                  <select
                    id={`${ids}-link`}
                    className="field__input"
                    value={link.value}
                    onChange={(e) => setLink((prev) => ({ ...prev, value: e.target.value }))}
                    aria-invalid={Boolean(linkError) || undefined}
                  >
                    {!link.value && <option value="">Elige qué paga</option>}
                    {linkOpts.debts.map((g) => (
                      <optgroup key={g.debt.id} label={g.debt.name}>
                        {g.options.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                    {linkOpts.jars.length > 0 && (
                      <optgroup label="Huchas (aportación extra)">
                        {linkOpts.jars.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                  {linkError ? (
                    <span className="form-error">{linkError}</span>
                  ) : (
                    linkNote && <span className="month-settings__hint">{linkNote}</span>
                  )}
                </div>
              )}
              {!link.on && savedLink && (
                <p className="summary__warn" role="status">
                  {savedLink.kind === 'abono'
                    ? 'Al guardar se quitará el enlace y el abono volverá a pendiente.'
                    : 'Al guardar se quitará el enlace con la hucha.'}
                </p>
              )}
            </div>
          )}
        </fieldset>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {readOnly && <p className="placeholder">El mes está cerrado: solo lectura.</p>}

        {!readOnly && (
          <div className="mov-form__actions">
            {editing &&
              !jarGroup &&
              movement?.status === 'previsto' &&
              values.status === 'previsto' && (
                <button className="button" type="button" onClick={markCharged} disabled={busy}>
                  Ya se ha cobrado
                </button>
              )}
            <button className="button button--primary" type="submit" disabled={busy}>
              {busy ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        )}

        {editing && movement && (
          <div className="mov-form__extra">
            {isCheckpoint ? (
              <p className="mov-form__flag">🚩 Es el último revisado en el banco.</p>
            ) : (
              <button
                className="button"
                type="button"
                disabled={busy}
                onClick={() => void run(() => repo.setCheckpoint(movement.id))}
              >
                🚩 Marcar como último revisado en el banco
              </button>
            )}
            {!readOnly && (
              <button
                className="button"
                type="button"
                disabled={busy}
                onClick={() => void run(() => onSetFirst(isFirst ? null : movement.id))}
              >
                {isFirst
                  ? 'Quitar marca de primer gasto del mes'
                  : 'Marcar como primer gasto del mes'}
              </button>
            )}
            {!readOnly &&
              (confirmDelete ? (
                <div className="mov-form__confirm" role="alert">
                  <span>
                    ¿Borrar «{movement.concept}»?
                    {saved &&
                      ` También se quitará la parte de ${savedDebt?.name ?? 'esa persona'} (${eur(saved.amount)}) de lo que te debe.`}{' '}
                    No se puede deshacer.
                  </span>
                  <button
                    className="button button--danger"
                    type="button"
                    disabled={busy}
                    onClick={() => void run(() => repo.deleteMovement(movement.id))}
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
              ))}
          </div>
        )}
      </form>
    </Modal>
  );
}
