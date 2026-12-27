import { useEffect, useMemo, useState } from 'react';
import { useRepo } from '../../data/RepoContext';
import type { Category, Month, Movement, Recurring } from '../../domain';
import { clearedKey, eur, groupMovements, groupPendingByMonth, ymLabel } from '../../domain';
import { SeeInMonth } from '../month/SeeInMonth';
import { BankJarEntry } from './BankJarEntry';
import { ChargeForm } from './ChargeForm';
import { JarPayForm } from './JarPayForm';
import { CheckpointPicker } from './CheckpointPicker';
import { MovementLine } from './MovementLine';
import { PlannedAmountForm } from './PlannedAmountForm';

interface Loaded {
  months: Month[];
  categories: Category[];
  pending: Movement[];
  checkpoint: Movement | null;
  /** Cobrados apuntados después del marcador; vacío si no hay marcador. */
  after: Movement[];
  /** Recurrentes por id: qué previstos son huchas de una misma superhucha. */
  recurring: Map<string, Recurring>;
}

/** Cuadrar con el banco (spec 04): marcador, previstos sin cobrar y apuntados después. */
export function BankPage() {
  const repo = useRepo();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState(false);
  const [charging, setCharging] = useState<Movement | null>(null);
  const [editing, setEditing] = useState<Movement | null>(null);
  /** Superhucha que se cobra entera, en un único pago. */
  const [jarCharging, setJarCharging] = useState<{
    name: string;
    movements: Movement[];
    ym: number;
  } | null>(null);
  const [picking, setPicking] = useState(false);
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [settings, months, categories, pending, recurring] = await Promise.all([
        repo.getSettings(),
        repo.listMonths(),
        repo.listCategories(),
        repo.listPending(),
        repo.listRecurring(),
      ]);
      const id = settings.bank_checkpoint_id;
      const checkpoint = id ? await repo.getMovement(id) : null;
      const after = checkpoint ? await repo.listCleared({ after: clearedKey(checkpoint) }) : [];
      return {
        months,
        categories,
        pending,
        checkpoint,
        after,
        recurring: new Map(recurring.map((r) => [r.id, r])),
      };
    })()
      .then((data) => {
        if (cancelled) return;
        setLoaded(data);
        setError(false);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [repo, version]);

  const lookups = useMemo(
    () => ({
      month: new Map(loaded?.months.map((m) => [m.id, m])),
      category: new Map(loaded?.categories.map((c) => [c.id, c.name])),
    }),
    [loaded],
  );
  const describe = (m: Movement) => {
    const month = lookups.month.get(m.month_id);
    return [month ? ymLabel(month.ym) : null, lookups.category.get(m.category_id)]
      .filter(Boolean)
      .join(' · ');
  };

  if (error) {
    return (
      <section>
        <h1>Banco</h1>
        <p className="form-error" role="alert">
          No se pudieron cargar los datos. Comprueba la conexión.
        </p>
      </section>
    );
  }
  if (!loaded) {
    return (
      <section>
        <h1>Banco</h1>
        <p className="placeholder" role="status">
          Cargando…
        </p>
      </section>
    );
  }

  const { checkpoint, after } = loaded;
  const pending = groupPendingByMonth(loaded.pending, loaded.months);
  const chargingMonth = charging ? lookups.month.get(charging.month_id) : undefined;

  /** "Ver en el mes" de un pago; nada si los datos de su mes se borraron (spec 08). */
  const seeInMonth = (m: Movement) => {
    const month = lookups.month.get(m.month_id);
    if (!month || month.snapshot) return undefined;
    return <SeeInMonth className="bank__charge" ym={month.ym} movementId={m.id} />;
  };
  const seeAction = (m: Movement) => {
    const link = seeInMonth(m);
    return link && <span className="bank__actions">{link}</span>;
  };

  /**
   * "Ver en el mes", «Importe» y «Cobrado» de un previsto; solo el primero si su mes está cerrado. Una hucha de una
   * superhucha solo lleva «Importe»: se cobra entera desde la raíz.
   */
  const actionsFor = (m: Movement, month: Month, inJar = false) =>
    month.closed ? (
      seeAction(m)
    ) : (
      <span className="bank__actions">
        {seeInMonth(m)}
        <button
          className="button bank__charge"
          type="button"
          aria-label={`Cambiar importe de ${m.concept}`}
          onClick={() => setEditing(m)}
        >
          Importe
        </button>
        {!inJar && (
          <button className="button bank__charge" type="button" onClick={() => setCharging(m)}>
            Cobrado
          </button>
        )}
      </span>
    );

  return (
    <section className="bank">
      <h1>Banco</h1>

      <div className="card">
        <h2 className="card__title">Último revisado en el banco</h2>
        {checkpoint ? (
          <MovementLine
            movement={checkpoint}
            detail={describe(checkpoint)}
            flag
            action={seeAction(checkpoint)}
          />
        ) : (
          <p className="placeholder">Aún no hay marcador.</p>
        )}
        <button className="button bank__change" type="button" onClick={() => setPicking(true)}>
          {checkpoint ? 'Cambiar marcador' : 'Elegir marcador'}
        </button>
      </div>

      <h2 className="section-title">
        Previstos sin cobrar ({pending.count}) · {eur(pending.total)}
      </h2>
      {pending.groups.length === 0 ? (
        <p className="placeholder">No hay previstos pendientes.</p>
      ) : (
        pending.groups.map((g) => (
          <div className="card bank__group" key={g.month.id}>
            <h3 className="bank__month">
              <span>
                {ymLabel(g.month.ym)}
                {g.month.closed && <span className="chip chip--muted">cerrado</span>}
              </span>
              <span className="mov__amount">{eur(g.total)}</span>
            </h3>
            <ul className="mov-list">
              {groupMovements(g.movements, loaded.recurring).map((item) =>
                item.kind === 'movement' ? (
                  <li key={item.movement.id}>
                    <MovementLine
                      movement={item.movement}
                      detail={lookups.category.get(item.movement.category_id)}
                      action={actionsFor(item.movement, g.month)}
                    />
                  </li>
                ) : (
                  <li key={`jar:${item.name}`}>
                    <BankJarEntry
                      name={item.name}
                      movements={item.movements}
                      total={item.total}
                      detail={[
                        ...new Set(item.movements.map((m) => lookups.category.get(m.category_id))),
                      ]
                        .filter(Boolean)
                        .join(', ')}
                      see={item.movements[0] && seeInMonth(item.movements[0])}
                      onCharge={
                        g.month.closed
                          ? undefined
                          : () =>
                              setJarCharging({
                                name: item.name,
                                movements: item.movements,
                                ym: g.month.ym,
                              })
                      }
                      actionFor={(m) => actionsFor(m, g.month, true)}
                    />
                  </li>
                ),
              )}
            </ul>
          </div>
        ))
      )}

      <h2 className="section-title">Apuntados después del marcador ({after.length})</h2>
      {!checkpoint ? (
        <p className="placeholder">Elige un marcador para ver lo apuntado después.</p>
      ) : after.length === 0 ? (
        <p className="placeholder">Nada apuntado desde el marcador.</p>
      ) : (
        <div className="card">
          <ul className="mov-list">
            {after.map((m) => (
              <li key={m.id}>
                <MovementLine movement={m} detail={describe(m)} action={seeAction(m)} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {charging && chargingMonth && (
        <ChargeForm
          movement={charging}
          month={chargingMonth}
          onClose={() => setCharging(null)}
          onDone={() => {
            setCharging(null);
            reload();
          }}
        />
      )}
      {jarCharging && (
        <JarPayForm
          name={jarCharging.name}
          movements={jarCharging.movements}
          ym={jarCharging.ym}
          statuses={['cobrado']}
          onClose={() => setJarCharging(null)}
          onDone={() => {
            setJarCharging(null);
            reload();
          }}
        />
      )}
      {editing && (
        <PlannedAmountForm
          movement={editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
      {picking && (
        <CheckpointPicker
          checkpointId={checkpoint?.id ?? null}
          describe={describe}
          onClose={() => setPicking(false)}
          onDone={() => {
            setPicking(false);
            reload();
          }}
        />
      )}
    </section>
  );
}
