import { createContext, useCallback, useContext, useEffect, useId, useMemo, useState } from 'react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';

/** Orden de «desplegar todo» o «ocultar todo»; `n` cambia en cada pulsación. */
interface Command {
  open: boolean;
  n: number;
}

interface ExpandAllValue {
  command: Command;
  /** Hay al menos un desplegable abierto. */
  anyOpen: boolean;
  /** Abre (o cierra) todos los desplegables de la pantalla. */
  setAll(open: boolean): void;
  /** Cada desplegable avisa de si está abierto. */
  report(id: string, open: boolean): void;
}

const ExpandAllContext = createContext<ExpandAllValue | null>(null);

/**
 * Lleva la cuenta de los desplegables abiertos de la pantalla Mes (categorías, superhuchas y
 * grupos de pagos) para que un solo botón los abra o los cierre todos.
 */
export function ExpandAllProvider({ children }: { children: ReactNode }) {
  const [command, setCommand] = useState<Command>({ open: false, n: 0 });
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(() => new Set());

  const report = useCallback((id: string, open: boolean) => {
    setOpenIds((ids) => {
      if (ids.has(id) === open) return ids;
      const next = new Set(ids);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  const setAll = useCallback((open: boolean) => setCommand((c) => ({ open, n: c.n + 1 })), []);

  const anyOpen = openIds.size > 0;
  const value = useMemo(
    () => ({ command, anyOpen, setAll, report }),
    [command, anyOpen, setAll, report],
  );
  return <ExpandAllContext.Provider value={value}>{children}</ExpandAllContext.Provider>;
}

/** Botón «+» / «−»: si hay algo desplegado lo cierra todo; si no, lo despliega todo. */
export function ExpandAllButton({ className }: { className: string }) {
  const ctx = useContext(ExpandAllContext);
  if (!ctx) return null;
  const { anyOpen, setAll } = ctx;
  return (
    <button
      className={className}
      type="button"
      onClick={() => setAll(!anyOpen)}
      aria-label={anyOpen ? 'Ocultar todo' : 'Desplegar todo'}
    >
      {anyOpen ? '−' : '+'}
    </button>
  );
}

/**
 * Estado abierto/cerrado de un desplegable que obedece al botón «+» / «−». Lo que aparece
 * después de una orden (p. ej. las superhuchas de una categoría recién desplegada) nace como
 * dice esa orden. Sin proveedor funciona como un `useState` normal.
 * Con `initial` nace abierto aunque no haya habido ninguna orden.
 */
export function useExpandable(initial = false): [boolean, Dispatch<SetStateAction<boolean>>] {
  const ctx = useContext(ExpandAllContext);
  const id = useId();
  const command = ctx?.command;
  const [open, setOpen] = useState(initial || (command?.open ?? false));
  const [seen, setSeen] = useState(command?.n);
  if (command && command.n !== seen) {
    setSeen(command.n);
    setOpen(command.open);
  }

  const report = ctx?.report;
  useEffect(() => {
    if (!report) return;
    report(id, open);
    return () => report(id, false);
  }, [report, id, open]);

  return [open, setOpen];
}
