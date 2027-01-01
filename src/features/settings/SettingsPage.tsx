import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useRepo } from '../../data/RepoContext';
import type { Category, Debt, Recurring, Settings } from '../../domain';
import { jarBalances, jarInitialCounts, permanentCategories, ymFromDate } from '../../domain';
import { CategorySettings } from './CategorySettings';
import { DataSettings } from './DataSettings';
import { GeneralSettings } from './GeneralSettings';
import { RecurringSettings } from './RecurringSettings';

interface Loaded {
  settings: Settings;
  categories: Category[];
  recurring: Recurring[];
  /** Para ver qué deuda paga cada hucha (spec 07 §9.4). */
  debts: Debt[];
  /** Saldo de cada hucha que lo tiene (spec 01 §7), en la vuelta del mes actual. */
  balances: Map<string, number>;
  /** Huchas cuyo saldo inicial es de una vuelta ya acabada y no cuenta. */
  pastInitial: Set<string>;
}

/** Ajustes (spec 03): general, categorías, recurrentes y datos. */
export function SettingsPage() {
  const repo = useRepo();
  const [searchParams, setSearchParams] = useSearchParams();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      repo.getSettings(),
      repo.listCategories(),
      repo.listRecurring(),
      repo.listDebts(),
      repo.listJarMovements(),
    ])
      .then(([settings, categories, recurring, debts, jarMovements]) => {
        if (cancelled) return;
        const ym = ymFromDate();
        setLoaded({
          settings,
          // Las categorías de un solo mes se gestionan desde la pantalla Mes.
          categories: permanentCategories(categories),
          recurring,
          debts,
          balances: jarBalances(recurring, jarMovements, debts, ym, 'vuelta'),
          pastInitial: new Set(
            recurring.filter((r) => !jarInitialCounts(r, jarMovements, ym)).map((r) => r.id),
          ),
        });
        setError(false);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [repo, version]);

  return (
    <section className="settings">
      <h1>Ajustes</h1>
      {error && (
        <p className="form-error" role="alert">
          No se pudieron cargar los ajustes. Comprueba la conexión.
        </p>
      )}
      {!loaded && !error && (
        <p className="placeholder" role="status">
          Cargando…
        </p>
      )}
      {loaded && (
        <>
          <h2 className="section-title">General</h2>
          <GeneralSettings settings={loaded.settings} onSaved={reload} />

          <h2 className="section-title">Categorías</h2>
          <CategorySettings
            categories={loaded.categories}
            recurring={loaded.recurring}
            onChanged={reload}
          />

          <h2 className="section-title">Recurrentes</h2>
          <RecurringSettings
            categories={loaded.categories}
            recurring={loaded.recurring}
            debts={loaded.debts}
            balances={loaded.balances}
            pastInitial={loaded.pastInitial}
            onChanged={reload}
            openId={searchParams.get('recurrente')}
            onOpenClosed={() => setSearchParams({}, { replace: true })}
          />
        </>
      )}

      <h2 className="section-title">Datos</h2>
      <DataSettings />
    </section>
  );
}
