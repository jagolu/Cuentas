import type { Category, Summary, Tone } from '../../domain';
import { carryMismatch, eur, eurSigned, pctText, summaryTone } from '../../domain';

interface Props {
  summary: Summary<Category>;
  carryOver: number;
  savingsDefault: number;
  previousResto: number | null;
  onUpdateCarry(carry: number): void;
  /** Desactiva "Actualizar arrastre" (guardando o mes cerrado). */
  busy: boolean;
}

type CarryWarningProps = Pick<Props, 'carryOver' | 'previousResto' | 'onUpdateCarry' | 'busy'>;

/** Aviso "Actualizar arrastre" si el mes anterior ya no termina en el arrastre guardado. */
export function CarryWarning({ carryOver, previousResto, onUpdateCarry, busy }: CarryWarningProps) {
  if (previousResto === null || !carryMismatch(carryOver, previousResto)) return null;
  return (
    <div className="summary__warn" role="status">
      <span>El mes anterior ahora termina en {eurSigned(previousResto)}.</span>
      <button
        className="button"
        type="button"
        onClick={() => onUpdateCarry(previousResto)}
        disabled={busy}
      >
        Actualizar arrastre
      </button>
    </div>
  );
}

/** Tarjeta resumen del mes (spec 03): resto, tabla Real/Esperado/% y pie. */
export function SummaryCard({
  summary: s,
  carryOver,
  savingsDefault,
  previousResto,
  onUpdateCarry,
  busy,
}: Props) {
  const tones = summaryTone(s, savingsDefault);
  const rows: { label: string; real: number; expected: number; pct: number; tone: Tone }[] = [
    {
      label: 'Fijos',
      real: s.real.fijos,
      expected: s.expected.fijos,
      pct: s.pct.fijos,
      tone: tones.fijos,
    },
    {
      label: 'Opcionales',
      real: s.real.opcionales,
      expected: s.expected.opcionales,
      pct: s.pct.opcionales,
      tone: tones.opcionales,
    },
    {
      label: 'Ahorro',
      real: s.real.ahorro,
      expected: s.expected.ahorro,
      pct: s.pct.ahorro,
      tone: tones.ahorro,
    },
  ];

  return (
    <section className="card summary" aria-label="Resumen del mes">
      <div className="summary__head">
        <span className="summary__label">Resto</span>
        <span className={`summary__resto tone--${tones.resto}`}>{eur(s.real.resto)}</span>
        <span className="summary__sub">
          Base {eur(s.base)} · Arrastre {eurSigned(carryOver)}
        </span>
      </div>

      <CarryWarning
        carryOver={carryOver}
        previousResto={previousResto}
        onUpdateCarry={onUpdateCarry}
        busy={busy}
      />

      <table className="summary__table">
        <thead>
          <tr>
            <th scope="col">
              <span className="visually-hidden">Grupo</span>
            </th>
            <th scope="col">Real</th>
            <th scope="col">Esperado</th>
            <th scope="col">%</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <th scope="row">{r.label}</th>
              <td className={`tone--${r.tone}`}>{eur(r.real)}</td>
              <td>{eur(r.expected)}</td>
              <td>{pctText(r.pct)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="summary__foot">
        <div>
          <dt>A tu cuenta principal</dt>
          <dd>{eur(s.toMainAccount)}</dd>
        </div>
        <div>
          <dt>Previsto sin cobrar</dt>
          <dd className="summary__previsto">{eur(s.pendingTotal)}</dd>
        </div>
        <div>
          <dt>Disponible sin previstos</dt>
          <dd>{eur(s.available)}</dd>
        </div>
        <div>
          <dt>Disponible sin presupuestar</dt>
          <dd>{eur(s.unassigned)}</dd>
        </div>
      </dl>
    </section>
  );
}
