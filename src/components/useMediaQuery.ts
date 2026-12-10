import { useCallback, useSyncExternalStore } from 'react';

/** Pantallas anchas (PC): el Mes se ve como la hoja del Excel (spec 03 § Mes en pantallas anchas). */
export const WIDE_QUERY = '(min-width: 1024px)';

/** ¿Cumple la pantalla la media query? Sin `matchMedia` (p. ej. en tests) responde `false`. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (typeof window === 'undefined' || !window.matchMedia) return () => {};
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(query).matches,
    () => false,
  );
}

/** ¿Es una pantalla ancha (≥ 1024 px)? */
export const useWideScreen = (): boolean => useMediaQuery(WIDE_QUERY);
