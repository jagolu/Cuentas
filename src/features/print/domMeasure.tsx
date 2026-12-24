import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { PrintBlock, PrintMeasure, PrintPayment } from '../../domain';
import { PrintBlockView, ShortCell } from './PrintBlocks';

/** Celda de referencia: una sola línea. */
const REFERENCE: PrintPayment = {
  id: '__ref',
  categoryId: '',
  concept: 'x',
  date: '2026-01-01',
  day: '01',
  amount: 1,
  status: 'cobrado',
  jar: false,
  first: false,
  linked: false,
};

/**
 * `PrintMeasure` con el DOM: pinta los bloques (con los mismos componentes y estilos que la
 * hoja) en `host`, un contenedor oculto sin transformaciones, y lee sus alturas. Si se piden
 * los mismos bloques con otro ancho, solo cambia el ancho.
 */
export function createDomMeasure(host: HTMLElement): PrintMeasure & { dispose(): void } {
  const root = createRoot(host);
  let rendered = '';

  function render(signature: string, content: ReactNode) {
    if (signature === rendered) return;
    flushSync(() => root.render(content));
    rendered = signature;
  }

  function childHeights(width: number): number[] {
    host.style.width = `${width}px`;
    const list = host.firstElementChild;
    if (!list) return [];
    return Array.from(list.children, (el) => el.getBoundingClientRect().height);
  }

  return {
    heights(blocks: readonly PrintBlock[], width: number) {
      render(
        `b:${blocks.map((b) => b.key).join('|')}`,
        <div>
          {blocks.map((b) => (
            <PrintBlockView key={b.key} block={b} />
          ))}
        </div>,
      );
      return childHeights(width);
    },
    fitsHalf(payments: readonly PrintPayment[], width: number) {
      render(
        `c:${payments.map((p) => p.id).join('|')}`,
        <div>
          <ShortCell p={REFERENCE} />
          {payments.map((p) => (
            <ShortCell key={p.id} p={p} />
          ))}
        </div>,
      );
      const [line = 0, ...rest] = childHeights(width);
      return rest.map((h) => h <= line + 0.5);
    },
    dispose() {
      root.unmount();
    },
  };
}
