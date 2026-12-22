import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import type { MonthData } from '../../data/Repo';
import { useRepo } from '../../data/RepoContext';
import type { Month, Recurring } from '../../domain';
import { parseYm, printTitle, ymFromDate } from '../../domain';
import { PrintSheet } from './PrintSheet';
import './print.css';

/** Hoja PDF de un mes, abierto o cerrado (`/mes/:ym/pdf`), fuera del marco de pestañas. */
export function PrintPage() {
  const ym = parseYm(useParams().ym);
  if (ym === null) return <Navigate to={`/mes/${ymFromDate()}`} replace />;
  return <PrintBody key={ym} ym={ym} />;
}

export interface PrintData {
  month: Month;
  data: MonthData;
  savingsDefault: number;
  recurring: Map<string, Recurring>;
}

type State =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'unavailable'; purged: boolean }
  | { kind: 'ready'; print: PrintData };

function PrintBody({ ym }: { ym: number }) {
  const repo = useRepo();
  const [state, setState] = useState<State>({ kind: 'loading' });

  // Los navegadores proponen el título como nombre del fichero. Al salir se restaura.
  useEffect(() => {
    const previous = document.title;
    document.title = printTitle(ym);
    return () => {
      document.title = previous;
    };
  }, [ym]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const month = await repo.getMonth(ym);
      if (!month || month.snapshot) {
        return { kind: 'unavailable', purged: Boolean(month) } as const;
      }
      const [data, settings, recurring] = await Promise.all([
        repo.monthData(month),
        repo.getSettings(),
        repo.listRecurring(),
      ]);
      return {
        kind: 'ready',
        print: {
          month,
          data,
          savingsDefault: settings.savings_default,
          recurring: new Map(recurring.map((r) => [r.id, r])),
        },
      } as const;
    })()
      .then((s) => {
        if (!cancelled) setState(s);
      })
      .catch(() => {
        if (!cancelled) setState({ kind: 'error' });
      });
    return () => {
      cancelled = true;
    };
  }, [repo, ym]);

  const back = (
    <Link className="button print-toolbar__button" to={`/mes/${ym}`}>
      Volver
    </Link>
  );

  switch (state.kind) {
    case 'loading':
      return (
        <p className="placeholder print-message" role="status">
          Cargando…
        </p>
      );
    case 'error':
      return (
        <div className="print-message">
          <p className="form-error" role="alert">
            No se pudo cargar el mes. Comprueba la conexión.
          </p>
          {back}
        </div>
      );
    case 'unavailable':
      return (
        <div className="print-message">
          <p>
            {state.purged
              ? 'Los datos de este mes se borraron: ya no se puede generar su PDF.'
              : 'Este mes no existe.'}
          </p>
          {back}
        </div>
      );
    case 'ready':
      return <PrintSheet print={state.print} back={back} />;
  }
}
