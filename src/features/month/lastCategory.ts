// Recuerda la última categoría usada en el formulario de movimiento (preferencia local del navegador).
const KEY = 'cuentas-ultima-categoria';

export function readLastCategory(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function rememberLastCategory(id: string): void {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // modo privado o almacenamiento bloqueado: no pasa nada
  }
}
