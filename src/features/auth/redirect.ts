/**
 * Ruta a la que volver tras iniciar sesión. Solo acepta rutas internas de la app
 * (evita redirecciones abiertas) y nunca el propio /login.
 */
export function safeRedirect(from: unknown): string {
  if (typeof from !== 'string' || !from.startsWith('/')) return '/';
  if (from.startsWith('//') || from.startsWith('/\\')) return '/';
  if (/^\/login(?:[/?#]|$)/.test(from)) return '/';
  return from;
}
