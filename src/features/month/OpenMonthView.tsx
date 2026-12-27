import { useEffect, useState } from 'react';
import { useWideScreen } from '../../components/useMediaQuery';
import { loadCarryTarget } from '../../data/carryActions';
import type { CarryTarget } from '../../data/carryActions';
import type { MonthData } from '../../data/Repo';
import { useRepo } from '../../data/RepoContext';
import type { Debt, DebtPayment, Month, Movement, Recurring } from '../../domain';
import { jarBalances } from '../../domain';
import type { MovementMarksInfo } from './MovementEntries';
import { JarPayForm } from '../bank/JarPayForm';
import { CategoryList } from './CategoryList';
import { CategorySheet } from './CategorySheet';
import { useTimedFocus } from './focusMovement';
import { MonthSettings } from './MonthSettings';
import { MovementForm } from './MovementForm';
import { SummaryCard } from './SummaryCard';
import { ValidateModal } from './ValidateModal';
import { WideSummary } from './WideSummary';

interface Props {
  month: Month;
  /** Pago que hay que enseñar y resaltar al llegar desde "Ver en el mes". */
  focusMovementId: string | null;
  /** El mes ha cambiado en el repositorio (p. ej. al actualizar el arrastre). */
  onMonthChange(month: Month): void;
  /** Ajustes del mes (⚙) abiertos desde la cabecera. */
  settingsOpen: boolean;
  onCloseSettings(): void;
  /** «Validar» (✓) abierto desde la cabecera. */
  validateOpen: boolean;
  onCloseValidate(): void;
  onDeleted(): void;
}

interface Loaded {
  data: MonthData;
  savingsDefault: number;
  checkpointId: string | null;
  /** Resto actual del mes anterior; null si no hay mes anterior. */
  previousResto: number | null;
  /** Conceptos usados antes, para autocompletar. */
  concepts: string[];
  /** Recurrentes por id: qué movimientos son huchas y de qué superhucha. */
  recurring: Map<string, Recurring>;
  /** Deudas y abonos: "Lo pagué por otra persona" (spec 07 §8). */
  debts: Debt[];
  debtPayments: DebtPayment[];
  /** Abonos que ya tienen movimiento en algún mes ("Es un pago de Atrasos", spec 07 §11). */
  linkedPaymentIds: string[];
  /** Abonos con compensación (partes de otra persona), de cualquier mes (spec 07 §8.8). */
  coverPaymentIds: string[];
  /** Saldo de cada hucha hasta este mes (spec 01 §7). */
  jarBalances: Map<string, number>;
  /** Próximo mes, si está abierto: a él se pueden arrastrar los previstos. */
  carryTarget: CarryTarget | null;
}

/** Formulario abierto: nuevo (con categoría opcional) o edición de un movimiento. */
type FormState = { movement?: Movement; categoryId?: string } | null;

/** Mes abierto: tarjeta resumen, lista de categorías y formulario de movimiento. */
export function OpenMonthView({
  month,
  focusMovementId,
  onMonthChange,
  settingsOpen,
  onCloseSettings,
  validateOpen,
  onCloseValidate,
  onDeleted,
}: Props) {
  const repo = useRepo();
  const wide = useWideScreen();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const focusId = useTimedFocus(focusMovementId, loaded !== null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<FormState>(null);
  /** Superhucha que se está pagando desde la raíz. */
  const [jarPay, setJarPay] = useState<{ name: string; movements: Movement[] } | null>(null);
  /** Se incrementa para recargar los datos tras un cambio (p. ej. un presupuesto). */
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      repo.monthData(month),
      repo.getSettings(),
      repo.previewNewMonth(month.ym),
      repo.listConcepts(),
      repo.listRecurring(),
      repo.listDebts(),
      repo.listDebtPayments(),
      repo.listDebtMovements(),
      repo.listJarMovements(),
      month.closed ? null : loadCarryTarget(repo, month.ym),
    ])
      .then(
        ([
          data,
          settings,
          preview,
          concepts,
          recurring,
          debts,
          debtPayments,
          debtMovements,
          jarMovements,
          carryTarget,
        ]) => {
          if (cancelled) return;
          setLoaded({
            data,
            savingsDefault: settings.savings_default,
            checkpointId: settings.bank_checkpoint_id,
            // previewNewMonth calcula el resto actual del mes existente más reciente anterior.
            previousResto: preview.prev ? preview.plan.month.carry_over : null,
            concepts,
            recurring: new Map(recurring.map((r) => [r.id, r])),
            debts,
            debtPayments,
            linkedPaymentIds: debtMovements.flatMap((m) =>
              m.debt_payment_id ? [m.debt_payment_id] : [],
            ),
            coverPaymentIds: debtMovements.flatMap((m) =>
              m.debt_payment_id && m.covers_movement_id ? [m.debt_payment_id] : [],
            ),
            jarBalances: jarBalances(recurring, jarMovements, debts, month.ym),
            carryTarget,
          });
          setError(false);
        },
      )
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [repo, month, version]);

  async function updateCarry(carry_over: number) {
    setBusy(true);
    try {
      await repo.saveMonth(month.id, { carry_over });
      onMonthChange({ ...month, carry_over });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  /** Marca (o quita) el primer gasto imputado del mes. */
  async function setFirstMovement(first_movement_id: string | null) {
    await repo.saveMonth(month.id, { first_movement_id });
    onMonthChange({ ...month, first_movement_id });
  }

  if (error) {
    return (
      <div className="card">
        <p className="form-error" role="alert">
          No se pudieron cargar los datos del mes. Comprueba la conexión.
        </p>
      </div>
    );
  }
  if (!loaded) {
    return (
      <p className="placeholder" role="status">
        Cargando…
      </p>
    );
  }
  const marks: MovementMarksInfo = {
    ym: month.ym,
    checkpointId: loaded.checkpointId,
    firstId: month.first_movement_id,
    recurring: loaded.recurring,
    jarBalances: loaded.jarBalances,
    focusId,
  };

  const summaryProps = {
    summary: loaded.data.summary,
    carryOver: month.carry_over,
    savingsDefault: loaded.savingsDefault,
    previousResto: loaded.previousResto,
    onUpdateCarry: updateCarry,
    busy: busy || month.closed,
  };
  const categoryProps = {
    data: loaded.data,
    marks,
    monthId: month.id,
    readOnly: month.closed,
    onChanged: reload,
    onAdd: (categoryId: string) => setForm({ categoryId }),
    onEditMovement: (movement: Movement) =>
      // Una compensación no se edita sola: se abre el gasto que compensa (spec 07 §8.3). El
      // ajuste de una devolución, tampoco: se abre su ingreso (§8.8).
      setForm({
        movement:
          loaded.data.movements.find(
            (m) => m.id === (movement.covers_movement_id ?? movement.offsets_movement_id),
          ) ?? movement,
      }),
    onPayJar: (name: string, movements: Movement[]) => setJarPay({ name, movements }),
  };

  return (
    <>
      {wide ? (
        <>
          <WideSummary {...summaryProps} />
          <CategorySheet {...categoryProps} />
        </>
      ) : (
        <>
          <SummaryCard {...summaryProps} />
          <CategoryList {...categoryProps} />
        </>
      )}

      {jarPay && (
        <JarPayForm
          name={jarPay.name}
          movements={jarPay.movements}
          ym={month.ym}
          statuses={['interno', 'cobrado']}
          onClose={() => setJarPay(null)}
          onDone={() => {
            setJarPay(null);
            reload();
          }}
        />
      )}

      {!month.closed && (
        <button
          className="fab"
          type="button"
          aria-label="Añadir movimiento"
          onClick={() => setForm({})}
        >
          +
        </button>
      )}

      {settingsOpen && (
        <MonthSettings
          month={month}
          movementCount={loaded.data.movements.length}
          previousResto={loaded.previousResto}
          onChange={onMonthChange}
          onDeleted={onDeleted}
          onClose={onCloseSettings}
        />
      )}

      {validateOpen && (
        <ValidateModal
          movements={loaded.data.movements}
          categories={loaded.data.categories}
          marks={marks}
          onClose={onCloseValidate}
        />
      )}

      {form && (
        <MovementForm
          month={month}
          categories={loaded.data.categories}
          movement={form.movement}
          presetCategoryId={form.categoryId}
          concepts={loaded.concepts}
          checkpointId={loaded.checkpointId}
          movements={loaded.data.movements}
          recurring={loaded.recurring}
          debts={loaded.debts}
          debtPayments={loaded.debtPayments}
          linkedPaymentIds={loaded.linkedPaymentIds}
          coverPaymentIds={loaded.coverPaymentIds}
          carryTarget={loaded.carryTarget}
          onSetFirst={setFirstMovement}
          onClose={() => setForm(null)}
          onDone={() => {
            setForm(null);
            reload();
          }}
        />
      )}
    </>
  );
}
