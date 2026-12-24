import type { ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PrintLayout, PrintMonthInput } from '../../domain';
import {
  choosePrintLayout,
  eur,
  eurSigned,
  pctText,
  printExportedText,
  printFooterRight,
  printSmallFontWarning,
  summaryTone,
  ymLabel,
} from '../../domain';
import { createDomMeasure } from './domMeasure';
import { PrintBlockView, PrintDot } from './PrintBlocks';
import type { PrintData } from './PrintPage';

interface Props {
  print: PrintData;
  /** Botón "Volver" al mes. */
  back: ReactNode;
}

/** A4 apaisado a 96 ppp: la hoja con sus márgenes de 10 mm (297 × 210 mm). */
const PAPER_WIDTH_PX = (297 / 25.4) * 96;

/**
 * Hoja imprimible: barra con "Imprimir / Guardar PDF" y "Volver" (no se imprime) y la hoja tal
 * cual saldrá, ajustada al ancho de la pantalla. La zona de pagos se mide y se encaja en el DOM.
 */
export function PrintSheet({ print, back }: Props) {
  const { month, data } = print;
  const zoneRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const fitRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<PrintLayout | null>(null);
  const [screenScale, setScreenScale] = useState(1);

  const input = useMemo<PrintMonthInput>(
    () => ({
      rows: data.summary.rows,
      real: data.summary.real,
      movements: data.movements,
      recurring: print.recurring,
      firstMovementId: month.first_movement_id,
      ym: month.ym,
    }),
    [data, print.recurring, month.first_movement_id, month.ym],
  );

  // Mide y elige paso y escala cuando las fuentes están listas.
  useEffect(() => {
    let cancelled = false;
    const fonts = document.fonts?.ready ?? Promise.resolve();
    void fonts.then(() => {
      const zone = zoneRef.current;
      const host = measureRef.current;
      if (cancelled || !zone || !host) return;
      const measure = createDomMeasure(host);
      try {
        const chosen = choosePrintLayout(
          input,
          { width: zone.clientWidth, height: zone.clientHeight },
          measure,
        );
        setLayout(chosen);
      } finally {
        measure.dispose();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [input]);

  // En pantalla la hoja se reduce para caber a lo ancho (al imprimir, tamaño real).
  useEffect(() => {
    const el = fitRef.current;
    if (!el) return;
    const update = () => setScreenScale(Math.min(1, el.clientWidth / PAPER_WIDTH_PX));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const warning = layout ? printSmallFontWarning(layout) : null;

  return (
    <div className="print-page print-theme">
      <div className="print-toolbar">
        {warning && (
          <p className="print-toolbar__warn" role="status">
            {warning}
          </p>
        )}
        {layout && !layout.fits && (
          <p className="print-toolbar__warn" role="status">
            Ni con la letra más pequeña cabe todo en una hoja: algunos pagos se salen.
          </p>
        )}
        <div className="print-toolbar__buttons">
          <button
            className="button button--primary print-toolbar__button"
            type="button"
            disabled={!layout}
            onClick={() => window.print()}
          >
            Imprimir / Guardar PDF
          </button>
          {back}
        </div>
      </div>

      <div className="print-fit" ref={fitRef}>
        <div
          className="print-fit__box"
          style={{ height: `calc(210mm * ${screenScale})`, width: `calc(297mm * ${screenScale})` }}
        >
          <div className="print-paper" style={{ transform: `scale(${screenScale})` }}>
            <div className="print-sheet">
              <header className="psheet__head">
                <span>Cuentas · {ymLabel(month.ym)}</span>
                <span>{month.closed ? 'Mes cerrado' : 'Mes abierto'}</span>
              </header>
              <PrintSummary print={print} />
              <PrintLegend />
              <div className="psheet__zone" ref={zoneRef}>
                {layout ? (
                  <Columns layout={layout} />
                ) : (
                  <p className="placeholder" role="status">
                    Preparando la hoja…
                  </p>
                )}
              </div>
              <footer className="psheet__foot">
                <span>{printExportedText()}</span>
                <span>{layout ? printFooterRight(layout) : ''}</span>
              </footer>
            </div>
          </div>
        </div>
      </div>

      <div className="print-measure" ref={measureRef} aria-hidden="true" />
    </div>
  );
}

/** Zona de pagos: maquetada a `W / k` y escalada con `scale(k)`. */
function Columns({ layout }: { layout: PrintLayout }) {
  const { k, columns, columnWidth, columnHeight } = layout;
  return (
    <div
      className="pcols"
      style={{
        width: `${100 / k}%`,
        height: `${100 / k}%`,
        transform: `scale(${k})`,
      }}
    >
      {columns.map((col, i) => (
        <div key={i} className="pcol" style={{ width: columnWidth, height: columnHeight }}>
          {col.map((b) => (
            <PrintBlockView key={b.key} block={b} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Resumen (siempre al mismo tamaño): mismos cálculos y colores que la tarjeta del Mes. */
function PrintSummary({ print }: { print: PrintData }) {
  const s = print.data.summary;
  const tones = summaryTone(s, print.savingsDefault);
  const groups = [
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
    <section className="psum" aria-label="Resumen del mes">
      <div className="psum__resto">
        <span className="psum__label">Resto</span>
        <span className={`psum__big tone--${tones.resto}`}>{eur(s.real.resto)}</span>
        <span className="psum__sub">
          Base {eur(s.base)} · Arrastre {eurSigned(print.month.carry_over)}
        </span>
      </div>
      {groups.map((g) => (
        <div key={g.label} className="psum__group">
          <span className="psum__label">{g.label}</span>
          <span className={`psum__value tone--${g.tone}`}>{eur(g.real)}</span>
          <span className="psum__sub">
            esperado {eur(g.expected)} · {pctText(g.pct)}
          </span>
        </div>
      ))}
      <div className="psum__foot">
        <span>
          A tu cuenta principal <strong>{eur(s.toMainAccount)}</strong>
        </span>
        <span>
          Previsto sin cobrar <strong>{eur(s.pendingTotal)}</strong>
        </span>
        <span>
          Presupuesto sin gastar <strong>{eur(s.budgetLeft)}</strong>
        </span>
      </div>
    </section>
  );
}

function PrintLegend() {
  return (
    <div className="plegend" aria-label="Leyenda">
      <span>
        <PrintDot status="cobrado" /> cobrado
      </span>
      <span>
        <PrintDot status="previsto" /> previsto
      </span>
      <span>
        <PrintDot status="interno" /> interno
      </span>
      <span>
        <span className="pfirst">1.º</span> primer gasto del mes
      </span>
      <span>🔗 enlazado a Atrasos</span>
      <span>
        <span className="plegend__box plegend__box--jar" /> hucha
      </span>
      <span>
        <span className="plegend__box plegend__box--group" /> grupo de pagos
      </span>
    </div>
  );
}
