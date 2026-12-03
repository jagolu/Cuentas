// "Empezar vacío" oculta la bienvenida durante la sesión del navegador (sessionStorage).
// Mientras no haya categorías, vuelve a salir la próxima vez que se abra la app.
import type { KeyValueStorage } from '../../data/MemoryRepo';

const KEY = 'cuentas-empezar-vacio';

export function isStartEmptyChosen(storage: KeyValueStorage | undefined): boolean {
  try {
    return storage?.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function rememberStartEmpty(storage: KeyValueStorage | undefined): void {
  try {
    storage?.setItem(KEY, '1');
  } catch {
    // Sin almacenamiento (modo privado): solo se pierde el recuerdo.
  }
}

/** sessionStorage si existe y se puede usar. */
export function sessionStore(): KeyValueStorage | undefined {
  try {
    return typeof sessionStorage === 'undefined' ? undefined : sessionStorage;
  } catch {
    return undefined;
  }
}
