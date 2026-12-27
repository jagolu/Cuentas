import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

/** Lo que dura el resaltado del pago (spec 03 § "Ver en el mes"). */
const FOCUS_MS = 2000;

/** `state` del enlace a `/mes/:ym` para que el Mes enseñe y resalte ese pago. */
export const focusState = (movementId: string | null) => ({ focusMovementId: movementId });

/** Pago que pide el enlace con el que se ha llegado; null si no pide ninguno. */
function requestedId(state: unknown): string | null {
  const id = (state as { focusMovementId?: unknown } | null)?.focusMovementId;
  return typeof id === 'string' ? id : null;
}

/**
 * Pago que hay que resaltar al llegar desde "Ver en el mes", o null. Se borra del historial al
 * leerlo, para que recargar o volver atrás no lo resalte otra vez.
 */
export function useRequestedMovement(): string | null {
  const { state } = useLocation();
  const navigate = useNavigate();
  const [id] = useState(() => requestedId(state));
  const pending = requestedId(state) !== null;
  useEffect(() => {
    if (pending) void navigate('.', { replace: true, state: null });
  }, [pending, navigate]);
  return id;
}

/** `id` durante `FOCUS_MS` desde que `ready` (los pagos ya se ven); después, null. */
export function useTimedFocus(id: string | null, ready: boolean): string | null {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (id === null || !ready) return;
    const timer = setTimeout(() => setDone(true), FOCUS_MS);
    return () => clearTimeout(timer);
  }, [id, ready]);
  return done ? null : id;
}
