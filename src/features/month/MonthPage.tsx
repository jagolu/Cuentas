import { useParams } from 'react-router';

export function MonthPage() {
  const { ym } = useParams();
  return (
    <section>
      <h1>Mes</h1>
      <p className="placeholder">Mes {ym}. Pantalla pendiente (fase 4).</p>
    </section>
  );
}
