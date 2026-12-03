import { useBackend } from '../data/RepoContext';
import type { DemoReason } from '../data/createRepo';

const DETAIL: Record<DemoReason, string> = {
  'sin-config': 'Configura Supabase en .env.local para guardarlos en la nube.',
  'config-incompleta': 'En .env.local falta la URL o la clave de Supabase.',
  'url-no-valida': 'La URL de Supabase en .env.local no es válida (debe empezar por https://).',
};

/** Aviso visible cuando la app no está conectada a Supabase. */
export function DemoBanner() {
  const backend = useBackend();
  if (backend.kind !== 'demo') return null;
  return (
    <div className="demo-banner" role="status">
      <strong>Modo demo:</strong> los datos se guardan solo en este navegador.{' '}
      {DETAIL[backend.reason]}
    </div>
  );
}
