import type { MovementStatus, PrintBlock, PrintCategoryHead, PrintPayment } from '../../domain';
import {
  PRINT_PAIR_GAP,
  STATUS_LABEL,
  STATUS_SHAPE,
  cleanPrintConcept,
  dayMonth,
  eur,
  movementAmountText,
  printAmount,
  printDay,
  repeatedTitle,
} from '../../domain';

/** Punto de estado con forma (● cobrado, ○ previsto, ■ interno): se lee en blanco y negro. */
export function PrintDot({ status }: { status: MovementStatus }) {
  return <span className={`pdot pdot--${status}`} role="img" aria-label={STATUS_LABEL[status]} />;
}

function Marks({ p }: { p: PrintPayment }) {
  return (
    <>
      {p.first && <span className="pfirst">1.º</span>}
      {p.linked && (
        <span className="plink" role="img" aria-label="Enlazado a Atrasos">
          🔗
        </span>
      )}
    </>
  );
}

/** Pago en su línea: punto, concepto, día ("02/11") e importe. */
function PaymentLine({ p }: { p: PrintPayment }) {
  return (
    <div className={`pl${p.jar ? ' pl--jar' : ''}`}>
      <PrintDot status={p.status} />
      <span className="pl__concept">
        <Marks p={p} />
        {p.concept}
      </span>
      <span className="pl__day">{dayMonth(p.date)}</span>
      <span className={`pl__amount${p.amount < 0 ? ' pl__amount--in' : ''}`}>
        {movementAmountText(p.amount)}
      </span>
    </div>
  );
}

/** Celda corta (subcolumna del paso 2): punto, concepto, día "02" e importe sin "€". */
export function ShortCell({ p }: { p: PrintPayment }) {
  return (
    <div className="pcell">
      <PrintDot status={p.status} />
      <span className="pl__concept">
        <Marks p={p} />
        {p.concept}
      </span>
      <span className="pl__day">{printDay(p.date)}</span>
      <span className={`pl__amount${p.amount < 0 ? ' pl__amount--in' : ''}`}>
        {printAmount(p.amount)}
      </span>
    </div>
  );
}

/** Importe de una lista: previsto con ○ (naranja), interno con ■ (azul), negativo en verde. */
function EntryAmount({ p }: { p: PrintPayment }) {
  const tone = p.amount < 0 ? 'in' : p.status;
  return (
    <span className={`pentry__amount pentry__amount--${tone}`}>
      {p.status !== 'cobrado' && `${STATUS_SHAPE[p.status]} `}
      {printAmount(p.amount)}
      {p.first && <span className="pfirst pfirst--after">1.º</span>}
      {p.linked && ' 🔗'}
    </span>
  );
}

/** Lista separada por « · ». */
function EntryList({ payments, withConcept }: { payments: PrintPayment[]; withConcept: boolean }) {
  return (
    <p className="pentries">
      {payments.map((p, i) => (
        <span key={p.id} className="pentry">
          {i > 0 && ' · '}
          {withConcept ? (
            <span className="pentry__concept">{cleanPrintConcept(p.concept)} </span>
          ) : (
            <span className="pentry__day">{printDay(p.date)} </span>
          )}
          <EntryAmount p={p} />
        </span>
      ))}
    </p>
  );
}

function noteContent(c: PrintCategoryHead) {
  const n = c.note;
  switch (n.kind) {
    case 'count':
      return `${n.count} ${n.count === 1 ? 'pago' : 'pagos'}`;
    case 'extra':
      return (
        <>
          gastado {eur(n.spent)} · <strong className="pextra">EXTRA +{eur(n.extra)}</strong>
        </>
      );
    case 'covered':
      return (
        <>
          gastado {eur(n.spent)} ·{' '}
          <strong className="pextra">se pasa {eur(n.covered)}</strong> (lo cubre la bolsa)
        </>
      );
    case 'normal':
      return n.remaining > 0
        ? `gastado ${eur(n.spent)} · quedaron ${eur(n.remaining)} sin gastar`
        : `gastado ${eur(n.spent)}`;
  }
}

function CategoryHead({ c }: { c: PrintCategoryHead }) {
  return (
    <div className="pcat">
      <div className="pcat__top">
        <span className="pcat__name">
          {c.name}
          {c.chips.map((chip) => (
            <span key={chip} className="pchip">
              {chip}
            </span>
          ))}
        </span>
        <span className="pcat__total">{eur(c.total)}</span>
      </div>
      <div className="pcat__note">{noteContent(c)}</div>
      {c.bar && (
        <span className={`bar pbar bar--${c.bar.tone}`}>
          <span className="bar__spent" style={{ width: `${c.bar.spent * 100}%` }} />
          <span className="bar__remaining" style={{ width: `${c.bar.remaining * 100}%` }} />
        </span>
      )}
    </div>
  );
}

function BlockContent({ block: b }: { block: PrintBlock }) {
  switch (b.kind) {
    case 'section':
      return (
        <div className="psec">
          <span>{b.title}</span>
          <span>{eur(b.total)}</span>
        </div>
      );
    case 'category':
      return <CategoryHead c={b.category} />;
    case 'continued':
      return <div className="pcont">{b.name} (sigue)</div>;
    case 'payment':
      return <PaymentLine p={b.payment} />;
    case 'pair':
      return (
        <div className="ppair" style={{ columnGap: PRINT_PAIR_GAP }}>
          <ShortCell p={b.left} />
          {b.right ? <ShortCell p={b.right} /> : <span />}
        </div>
      );
    case 'repeated':
      return (
        <div className="prep">
          <div className="pl">
            <PrintDot status={b.status} />
            <span className="pl__concept">{repeatedTitle(b)}</span>
          </div>
          <EntryList payments={b.payments} withConcept={false} />
        </div>
      );
    case 'group':
      return (
        <div className={`pgroup pgroup--${b.variant}`}>
          <div className="pl pgroup__head">
            <PrintDot status={b.status} />
            <span className="pl__concept">
              {b.name}
              <span className="pgroup__count">
                {b.payments.length}{' '}
                {b.variant === 'jar' ? (b.payments.length === 1 ? 'hucha' : 'huchas') : 'pagos'}
              </span>
            </span>
            <span />
            <span className={`pl__amount${b.total < 0 ? ' pl__amount--in' : ''}`}>
              {movementAmountText(b.total)}
            </span>
          </div>
          <div className="pgroup__body">
            {b.list ? (
              <EntryList payments={b.payments} withConcept />
            ) : (
              b.payments.map((p) => <PaymentLine key={p.id} p={p} />)
            )}
          </div>
        </div>
      );
  }
}

/** Un bloque de la zona de pagos. El envoltorio es lo que se mide: no se parte. */
export function PrintBlockView({ block }: { block: PrintBlock }) {
  return (
    <div className="pblock">
      <BlockContent block={block} />
    </div>
  );
}
