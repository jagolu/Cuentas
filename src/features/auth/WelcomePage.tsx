import { useState } from 'react';
import { DemoBanner } from '../../components/DemoBanner';
import { useRepo } from '../../data/RepoContext';

interface Props {
  /** Se llama tras cargar la configuración del Excel. */
  onSeeded(): void;
  onStartEmpty(): void;
}

/** Pantalla "primera vez" (spec 03): no hay categorías todavía. */
export function WelcomePage({ onSeeded, onStartEmpty }: Props) {
  const repo = useRepo();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSeed() {
    setBusy(true);
    setError(null);
    try {
      await repo.seedFromExcel();
      onSeeded();
    } catch (e) {
      setError(
        `No se pudo cargar la configuración. ${e instanceof Error ? e.message : ''}`.trim(),
      );
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <DemoBanner />
      <div className="login__card">
        <h1 className="login__title">Bienvenido a Cuentas</h1>
        <p className="welcome__text">
          Todavía no hay categorías. Puedes cargar las categorías, los presupuestos y los
          recurrentes de tu Excel, o empezar desde cero.
        </p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button
          className="button button--primary"
          type="button"
          onClick={handleSeed}
          disabled={busy}
        >
          {busy ? 'Cargando…' : 'Cargar mi configuración del Excel'}
        </button>
        <button className="button" type="button" onClick={onStartEmpty} disabled={busy}>
          Empezar vacío
        </button>
      </div>
    </div>
  );
}
