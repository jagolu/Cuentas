import type { Category, Group, Summary } from '../../domain';
import { amountText, eur, eurSigned, pctText, summaryTone } from '../../domain';
import { CarryWarning } from './SummaryCard';

interface Props {
  summary: Summary<Category>;
  carryOver: number;
  savingsDefault: number;
  previousResto: number | null;
  onUpdateCarry(carry: number): void;
  busy: boolean;
}

/** Total de cada categoría del grupo, en el orden del Mes (bloques Fijos y Opcionales). */
function GroupRows({ summary, grp }: { summary: Summary<Category>; grp: Group }) {
  return (
    <dl className="xl-block__rows">
      {summary.rows
        .filter((r) => r.grp === grp)
        .map((r) => (
          <div key={r.id}>
            <dt>{r.name}</dt>
            <dd>{amountText(r.total)}</dd>
          </div>
        ))}
    </dl>
  );
}

/**
 * Cabecera del Mes en pantallas anchas, como la del Excel (spec 03 § Mes en pantallas anchas):
 * Base, Fijos, Ahorro, Opcionales y Resumen, con la leyenda de colores debajo.
 */
export function WideSummary({
  summary: s,
  carryOver,
  savingsDefault,
  previousResto,
  onUpdateCarry,
  busy,
}: Props) {
  const tones = summaryTone(s, savingsDefault);
  const resumen = [
    { label: 'Fijos', expected: s.expected.fijos, real: s.real.fijos, tone: tones.fijos },
    {
      label: 'Opcionales',
      expected: s.expected.opcionales,
      real: s.real.opcionales,
      tone: tones.opcionales,
    },
    { label: 'Ahorro', expected: s.expected.ahorro, real: s.real.ahorro, tone: tones.ahorro },
  ];

  return (
    <>
      <section className="xl-head" aria-label="Resumen del mes">
        <div className="xl-block xl-block--base">
          <h3 className="xl-block__title">Base</h3>
          <p className="xl-block__big">{amountText(s.base)}</p>
          <p className="xl-block__sub">Arrastre {eurSigned(carryOver)}</p>
          <h3 className="xl-block__title" title="A tu cuenta principal">
            Caixa
          </h3>
          <p className="xl-block__big">{amountText(s.toMainAccount)}</p>
        </div>

        <div className="xl-block xl-block--fijos">
          <h3 className="xl-block__title">
            Fijos <span>{pctText(s.pct.fijos)}</span>
          </h3>
          <GroupRows summary={s} grp="fijo" />
        </div>

        <div className="xl-block xl-block--ahorro">
          <h3 className="xl-block__title">
            Ahorro <span>{pctText(s.pct.ahorro)}</span>
          </h3>
          <p className="xl-block__big">{amountText(s.real.ahorro)}</p>
          <dl className="xl-block__rows">
            <div>
              <dt>Previsto sin cobrar</dt>
              <dd className="summary__previsto">{amountText(s.pendingTotal)}</dd>
            </div>
            <div>
              <dt>Disponible sin previstos</dt>
              <dd>{amountText(s.available)}</dd>
            </div>
            <div>
              <dt>Disponible sin presupuestar</dt>
              <dd>{amountText(s.unassigned)}</dd>
            </div>
          </dl>
        </div>

        <div className="xl-block xl-block--opcionales">
          <h3 className="xl-block__title">
            Opcionales <span>{pctText(s.pct.opcionales)}</span>
          </h3>
          <GroupRows summary={s} grp="opcional" />
        </div>

        <div className="xl-block xl-block--resumen">
          <h3 className="xl-block__title">Resumen</h3>
          <table className="xl-resumen">
            <thead>
              <tr>
                <th scope="col">
                  <span className="visually-hidden">Grupo</span>
                </th>
                <th scope="col">Esperado</th>
                <th scope="col">Real</th>
              </tr>
            </thead>
            <tbody>
              {resumen.map((r) => (
                <tr key={r.label}>
                  <th scope="row">{r.label}</th>
                  <td>{amountText(r.expected)}</td>
                  <td>
                    <span className={`xl-pill xl-pill--${r.tone}`}>{amountText(r.real)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="xl-resumen__resto">
            <span>Resto</span>
            <strong className={`tone--${tones.resto}`}>{eur(s.real.resto)}</strong>
          </p>
        </div>
      </section>

      <CarryWarning
        carryOver={carryOver}
        previousResto={previousResto}
        onUpdateCarry={onUpdateCarry}
        busy={busy}
      />

      <ul className="xl-legend" aria-label="Colores de los importes">
        <li>
          <span className="xl-legend__swatch mov__cell--cobrado" /> Cobrado
        </li>
        <li>
          <span className="xl-legend__swatch mov__cell--previsto" /> Previsto
        </li>
        <li>
          <span className="xl-legend__swatch mov__cell--interno" /> Interno
        </li>
        <li>
          <span className="xl-legend__swatch xl-legend__swatch--hucha" /> Hucha
        </li>
        <li>
          <span className="xl-legend__swatch mov__cell--first" /> 1.º del mes
        </li>
      </ul>
    </>
  );
}
