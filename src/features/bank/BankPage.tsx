import { useEffect, useMemo, useState } from 'react';
import { useRepo } from '../../data/RepoContext';
import type { Category, Month, Movement } from '../../domain';
import { eur, groupPendingByMonth, ymLabel } from '../../domain';
import { ChargeForm } from './ChargeForm';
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
}

/** Cuadrar con el banco (spec 04): marcador, previstos sin cobrar y apuntados después. */
export function BankPage() {
  const repo = useRepo();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState(false);
  const [charging, setCharging] = useState<Movement | null>(null);
  const [editing, setEditing] = useState<Movement | null>(null);
  const [picking, setPicking] = useState(false);
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [settings, months, categories, pending] = await Promise.all([
        repo.getSettings(),
        repo.listMonths(),
        repo.listCategories(),
        repo.listPending(),
      ]);
      const id = settings.bank_checkpoint_id;
      const checkpoint = id ? await repo.getMovement(id) : null;
      const after = checkpoint ? await repo.listCleared({ after: checkpoint.created_at }) : [];
      return { months, categories, pending, checkpoint, after };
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

  return (
    <section className="bank">
      <h1>Banco</h1>

      <div className="card">
        <h2 className="card__title">Último revisado en el banco</h2>
        {checkpoint ? (
          <MovementLine movement={checkpoint} detail={describe(checkpoint)} flag />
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
              {g.movements.map((m) => (
                <li key={m.id}>
                  <MovementLine
                    movement={m}
                    detail={lookups.category.get(m.category_id)}
                    action={
                      g.month.closed ? undefined : (
                        <span className="bank__actions">
                          <button
                            className="button bank__charge"
                            type="button"
                            aria-label={`Cambiar importe de ${m.concept}`}
                            onClick={() => setEditing(m)}
                          >
                            Importe
                          </button>
                          <button
                            className="button bank__charge"
                            type="button"
                            onClick={() => setCharging(m)}
                          >
                            Cobrado
                          </button>
                        </span>
                      )
                    }
                  />
                </li>
              ))}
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
                <MovementLine movement={m} detail={describe(m)} />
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
