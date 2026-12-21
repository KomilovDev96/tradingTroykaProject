import { Fragment } from 'react';
import { useT, type TranslationKey } from '../../shared/i18n';

/** A candle in BUY geometry: prices as heights in a 150-high picture (smaller y = higher price). */
type K = { o: number; h: number; l: number; c: number };

interface Guide {
  shape: 'HAMMER' | 'INVERTED_HAMMER' | 'ENGULFING' | 'HARAMI' | 'PIERCING' | 'DOJI_STAR' | 'TWEEZER' | 'SOLDIERS';
  buy: string;
  sell: string;
  candles: K[];
  /** How many of the last candles make the pattern (the stop sits behind their extreme). */
  span: number;
}

const red = (o: number, c: number, h = o - 4, l = c + 4): K => ({ o, c, h, l });

const GUIDES: Guide[] = [
  { shape: 'HAMMER', buy: 'HAMMER', sell: 'SHOOTING_STAR', span: 1, candles: [red(40, 74), { o: 84, c: 80, h: 78, l: 112 }] },
  { shape: 'INVERTED_HAMMER', buy: 'INVERTED_HAMMER', sell: 'HANGING_MAN', span: 1, candles: [red(40, 74), { o: 100, c: 96, h: 66, l: 102 }] },
  { shape: 'ENGULFING', buy: 'BULLISH_ENGULFING', sell: 'BEARISH_ENGULFING', span: 2, candles: [red(50, 72, 46, 76), { o: 76, c: 44, h: 42, l: 78 }] },
  { shape: 'HARAMI', buy: 'BULLISH_HARAMI', sell: 'BEARISH_HARAMI', span: 2, candles: [red(40, 90, 36, 94), { o: 78, c: 66, h: 62, l: 82 }] },
  { shape: 'PIERCING', buy: 'PIERCING_LINE', sell: 'DARK_CLOUD_COVER', span: 2, candles: [red(44, 88, 40, 92), { o: 96, c: 64, h: 60, l: 98 }] },
  { shape: 'DOJI_STAR', buy: 'MORNING_DOJI_STAR', sell: 'EVENING_DOJI_STAR', span: 3, candles: [red(40, 84, 36, 88), { o: 92, c: 91, h: 86, l: 98 }, { o: 88, c: 56, h: 52, l: 90 }] },
  { shape: 'TWEEZER', buy: 'TWEEZER_BOTTOM', sell: 'TWEEZER_TOP', span: 2, candles: [{ o: 60, c: 90, h: 40, l: 104 }, { o: 92, c: 60, h: 56, l: 104 }] },
  { shape: 'SOLDIERS', buy: 'THREE_SOLDIERS', sell: 'THREE_CROWS', span: 3, candles: [{ o: 120, c: 98, h: 96, l: 124 }, { o: 108, c: 76, h: 72, l: 112 }, { o: 92, c: 52, h: 48, l: 96 }] },
];

const flip = (y: number) => 150 - y;

function Picture({ guide, side }: { guide: Guide; side: 'BUY' | 'SELL' }) {
  const t = useT();
  const sell = side === 'SELL';
  const candles = guide.candles.map((k) => (sell ? { o: flip(k.o), c: flip(k.c), h: flip(k.l), l: flip(k.h) } : k));
  const last = candles[candles.length - 1];
  const span = candles.slice(-guide.span);
  const entry = last.c;
  // The stop is behind the extreme of the signal candles, the target is at the opposite zone.
  const extremes = span.flatMap((k) => [k.h, k.l]);
  const stopY = sell ? Math.min(...extremes) : Math.max(...extremes);
  const target = sell ? 128 : 22;
  const entryY = entry;
  const x0 = 34;
  const levels: Array<{ y: number; kind: 'entry' | 'stop' | 'tp'; label: TranslationKey }> = [
    { y: target, kind: 'tp', label: sell ? 'how.d.support' : 'how.d.resistance' },
    { y: entryY, kind: 'entry', label: 'how.d.entry' },
    { y: stopY, kind: 'stop', label: 'how.d.stop' },
  ];
  const lastX = x0 + (candles.length - 1) * 34 + 7;
  const gap = 12 - Math.abs(stopY - entryY);
  const nudge = (kind: 'entry' | 'stop' | 'tp') => (gap <= 0 || kind === 'tp' ? 0 : ((kind === 'stop') === stopY > entryY ? 1 : -1) * (gap / 2));
  return (
    <svg viewBox="0 0 320 150" role="img" aria-label={t('how.d.aria')} className="how-svg" preserveAspectRatio="xMidYMid meet">
      {levels.map((l) => (
        <g key={l.kind} className={`how-level how-level--${l.kind}`}>
          <line x1={6} x2={226} y1={l.y} y2={l.y} />
          <text x={232} y={l.y + 3.5 + nudge(l.kind)}>
            {t(l.label)}
          </text>
        </g>
      ))}
      {candles.map((k, i) => {
        const x = x0 + i * 34;
        const falling = k.c > k.o; // y grows downward: a larger close height means the price fell
        const colour = falling ? 'var(--neg)' : 'var(--pos)';
        const top = Math.min(k.o, k.c);
        return (
          <g key={i}>
            <line x1={x + 7} x2={x + 7} y1={Math.min(k.h, k.l)} y2={Math.max(k.h, k.l)} stroke={colour} strokeWidth={1.6} />
            <rect x={x} y={top} width={14} height={Math.max(2, Math.abs(k.o - k.c))} rx={2} fill={colour} fillOpacity={0.75} stroke={colour} />
          </g>
        );
      })}
      <line x1={lastX} x2={lastX} y1={entryY} y2={target + (sell ? -10 : 10)} stroke="var(--pos)" strokeWidth={1.6} strokeDasharray="4 3" />
      <circle cx={lastX} cy={entryY} r={4} className="how-dot" />
    </svg>
  );
}

/** Pattern atlas for the candle strategies: each signal candle with its entry, stop and target, and who it is for. */
export function PatternGuide() {
  const t = useT();
  return (
    <section className="how-card">
      <h3 className="how-h">{t('pg.title' as TranslationKey)}</h3>
      <p className="how-lead">{t('pg.lead' as TranslationKey)}</p>
      <div className="pg">
        {(['BUY', 'SELL'] as const).map((side) => (
          <h4 key={side} className={`pg__side pg__side--${side.toLowerCase()}`}>
            {t((side === 'BUY' ? 'pg.buy' : 'pg.sell') as TranslationKey)}
          </h4>
        ))}
        {GUIDES.map((g) => (
          <Fragment key={g.shape}>
            {(['BUY', 'SELL'] as const).map((side) => (
              <figure key={side} className={`pg__card pg__card--${side.toLowerCase()}`}>
                <figcaption>{t(`zs.pattern.${side === 'BUY' ? g.buy : g.sell}` as TranslationKey)}</figcaption>
                <Picture guide={g} side={side} />
              </figure>
            ))}
            <div className="pg__text">
              <p>
                <strong>{t('pg.look' as TranslationKey)}: </strong>
                {t(`pg.${g.shape}.look` as TranslationKey)}
              </p>
              <p>
                <strong>{t('pg.why' as TranslationKey)}: </strong>
                {t(`pg.${g.shape}.why` as TranslationKey)}
              </p>
            </div>
          </Fragment>
        ))}
      </div>
      <p className="how-note">{t('pg.note' as TranslationKey)}</p>
    </section>
  );
}
