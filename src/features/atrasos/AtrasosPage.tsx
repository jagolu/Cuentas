import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useRepo } from '../../data/RepoContext';
import type {
  Category,
  Debt,
  DebtPayment,
  DebtRow,
  Month,
  Movement,
  Recurring,
} from '../../domain';
import {
  atrasosBalance,
  deferredSummary,
  eur,
  eurSigned,
  groupDebts,
  permanentCategories,
  ymFromDate,
} from '../../domain';
import { DebtDetail } from './DebtDetail';
import { DebtForm } from './DebtForm';

interface Loaded {
  recurring: Recurring[];
  debts: Debt[];
  payments: DebtPayment[];
  debtMovements: Movement[];
  months: Month[];
  categories: Category[];
}

/** Atrasos (spec 07 §6): balance, pagos aplazados y deudas en los dos sentidos. */
export function AtrasosPage() {
  const repo = useRepo();
  const navigate = useNavigate();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const reload = () => setVersion((v) => v + 1);
  const ym = ymFromDate();

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      repo.listRecurring(),
      repo.listDebts(),
      repo.listDebtPayments(),
      repo.listDebtMovements(),
      repo.listMonths(),
      repo.listCategories(),
    ])
      .then(([recurring, debts, payments, debtMovements, months, categories]) => {
        if (cancelled) return;
        setLoaded({
          recurring,
          debts,
          payments,
          debtMovements,
          months,
          categories: permanentCategories(categories),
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

  if (error) {
    return (
      <section>
        <h1>Atrasos</h1>
        <p className="form-error" role="alert">
          No se pudieron cargar los datos. Comprueba la conexión.
        </p>
      </section>
    );
  }
  if (!loaded) {
    return (
      <section>
        <h1>Atrasos</h1>
        <p className="placeholder" role="status">
          Cargando…
        </p>
      </section>
    );
  }

  const debt = selected ? loaded.debts.find((d) => d.id === selected) : undefined;
  if (debt) {
    return (
      <DebtDetail
        key={debt.id}
        debt={debt}
        debts={loaded.debts}
        payments={loaded.payments}
        debtMovements={loaded.debtMovements}
        months={loaded.months}
        categories={loaded.categories}
        recurring={loaded.recurring}
        ym={ym}
        onBack={() => {
          setSelected(null);
          reload();
        }}
        onChanged={reload}
      />
    );
  }

  const balance = atrasosBalance(loaded.recurring, loaded.debts, loaded.payments, ym);
  const deferred = deferredSummary(loaded.recurring, ym);
  const groups = groupDebts(loaded.debts, loaded.payments, ym);

  const debtList = (rows: DebtRow[], empty: string) =>
    rows.length === 0 ? (
      <p className="placeholder">{empty}</p>
    ) : (
      <ul className="cat-list">
        {rows.map((row) => (
          <DebtRowView key={row.debt.id} row={row} onOpen={() => setSelected(row.debt.id)} />
        ))}
      </ul>
    );

  return (
    <section className="atrasos">
      <h1>Atrasos</h1>

      <div className="card summary__head" aria-label="Balance">
        <span className="summary__label">Balance</span>
        <span
          className={`summary__resto ${balance.balance > 0 ? 'amount--pos' : balance.balance < 0 ? 'amount--neg' : ''}`}
        >
          {eurSigned(balance.balance)}
        </span>
        <span className="summary__sub">
          {balance.balance > 0 ? 'a tu favor' : balance.balance < 0 ? 'debes' : 'en paz'}
        </span>
        <span className="summary__sub">
          Aplazados {eur(balance.deferred)} · Te deben {eur(balance.owedToMe)} · Debes{' '}
          {eur(balance.iOwe)}
        </span>
      </div>

      <h2 className="section-title">Pagos aplazados · {eur(deferred.perMonth)}/mes</h2>
      {deferred.rows.length === 0 ? (
        <p className="placeholder">
          Ninguno. Márcalos en Ajustes › Recurrentes con «Pago aplazado (ya lo pagué)».
        </p>
      ) : (
        <div className="card">
          <ul className="mov-list">
            {deferred.rows.map((r) => (
              <li key={r.id}>
                <button
                  className={`settings-row${r.remaining === 0 ? ' settings-row--off' : ''}`}
                  type="button"
                  onClick={() => navigate(`/ajustes?recurrente=${encodeURIComponent(r.id)}`)}
                >
                  <span className="settings-row__name">
                    {r.concept}
                    <span className="chip chip--muted">
                      {r.k}/{r.installments} · {eur(r.amount)}/mes
                    </span>
                  </span>
                  <span className="mov__amount">{eur(r.remaining)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <h2 className="section-title">Te deben · {eur(balance.owedToMe)}</h2>
      {debtList(groups.owedToMe, 'Nadie te debe nada.')}

      <h2 className="section-title">Debes · {eur(balance.iOwe)}</h2>
      {debtList(groups.iOwe, 'No debes nada.')}

      <button
        className="button button--primary atrasos__new"
        type="button"
        onClick={() => setCreating(true)}
      >
        + Nueva deuda
      </button>

      {groups.settled.length > 0 && (
        <details className="atrasos__settled">
          <summary>Saldadas ({groups.settled.length})</summary>
          {debtList(groups.settled, '')}
        </details>
      )}

      {creating && (
        <DebtForm
          debts={loaded.debts}
          categories={loaded.categories}
          recurring={loaded.recurring}
          months={loaded.months}
          ym={ym}
          onClose={() => setCreating(false)}
          onDone={(id) => {
            setCreating(false);
            setSelected(id);
            reload();
          }}
        />
      )}
    </section>
  );
}

/** Fila de deuda: nombre, barra de pagado sobre total, resto y "atrasado X €". */
function DebtRowView({ row, onOpen }: { row: DebtRow; onOpen(): void }) {
  const { debt, summary, paymentCount } = row;
  const ratio = debt.total > 0 ? Math.min(1, Math.max(0, summary.paid / debt.total)) : 0;
  return (
    <li className="cat">
      <button className="cat__head" type="button" onClick={onOpen}>
        <span className="cat__top">
          <span className="cat__name">
            {debt.name}
            {summary.overdue !== 0 && (
              <span className="chip chip--atrasado">atrasado {eur(summary.overdue)}</span>
            )}
          </span>
          <span className="cat__total">{eur(summary.remaining)}</span>
        </span>
        {paymentCount > 0 && (
          <span className="bar" aria-hidden="true">
            <span className="bar__spent" style={{ width: `${ratio * 100}%` }} />
          </span>
        )}
        <span className="cat__note">
          {paymentCount === 0 ? 'sin abonos' : `pagado ${eur(summary.paid)} de ${eur(debt.total)}`}
        </span>
      </button>
    </li>
  );
}
