import { useT, type TranslationKey } from '../../shared/i18n';

/** A candle drawn by heights in a 100-high picture (smaller y = higher price): open, close, high, low. */
type K = { o: number; c: number; h: number; l: number };

interface Model {
  id: string;
  /** The side the signal points to. */
  side: 'BUY' | 'SELL';
  /** How many candles make the model. */
  bars: number;
  /** The engine recognises this shape (the mirror of one of its own six), so it can open a trade. */
  used: boolean;
  /** Translation key of the name: the strategies' own names where they exist. */
  name: TranslationKey;
  candles: K[];
}

const apName = (id: string) => `ap.n.${id}` as TranslationKey;
const zsName = (id: string) => `zs.pattern.${id}` as TranslationKey;

/** The 14 models of the smart-money.trading candlestick page, in its order. */
const MODELS: Model[] = [
  { id: 'HAMMER', side: 'BUY', bars: 1, used: true, name: zsName('HAMMER'), candles: [{ o: 20, c: 50, h: 16, l: 54 }, { o: 60, c: 56, h: 54, l: 92 }] },
  { id: 'HANGING_MAN', side: 'SELL', bars: 1, used: true, name: zsName('HANGING_MAN'), candles: [{ o: 70, c: 40, h: 36, l: 74 }, { o: 28, c: 24, h: 22, l: 60 }] },
  { id: 'INVERTED_HAMMER', side: 'BUY', bars: 1, used: true, name: zsName('INVERTED_HAMMER'), candles: [{ o: 20, c: 50, h: 16, l: 54 }, { o: 62, c: 58, h: 28, l: 64 }] },
  { id: 'SHOOTING_STAR', side: 'SELL', bars: 1, used: true, name: zsName('SHOOTING_STAR'), candles: [{ o: 70, c: 40, h: 36, l: 74 }, { o: 36, c: 40, h: 8, l: 42 }] },
  { id: 'BULLISH_ENGULFING', side: 'BUY', bars: 2, used: true, name: zsName('BULLISH_ENGULFING'), candles: [{ o: 50, c: 62, h: 48, l: 64 }, { o: 66, c: 38, h: 34, l: 68 }] },
  { id: 'BEARISH_ENGULFING', side: 'SELL', bars: 2, used: true, name: zsName('BEARISH_ENGULFING'), candles: [{ o: 62, c: 50, h: 48, l: 64 }, { o: 46, c: 74, h: 42, l: 78 }] },
  { id: 'TWEEZER_BOTTOM', side: 'BUY', bars: 2, used: false, name: apName('TWEEZER_BOTTOM'), candles: [{ o: 40, c: 70, h: 36, l: 84 }, { o: 72, c: 46, h: 44, l: 84 }] },
  { id: 'TWEEZER_TOP', side: 'SELL', bars: 2, used: false, name: apName('TWEEZER_TOP'), candles: [{ o: 70, c: 40, h: 20, l: 74 }, { o: 38, c: 66, h: 20, l: 70 }] },
  { id: 'MORNING_STAR', side: 'BUY', bars: 3, used: false, name: apName('MORNING_STAR'), candles: [{ o: 30, c: 70, h: 26, l: 74 }, { o: 80, c: 76, h: 72, l: 84 }, { o: 72, c: 36, h: 32, l: 74 }] },
  { id: 'EVENING_STAR', side: 'SELL', bars: 3, used: false, name: apName('EVENING_STAR'), candles: [{ o: 70, c: 30, h: 26, l: 74 }, { o: 24, c: 28, h: 18, l: 32 }, { o: 32, c: 68, h: 28, l: 72 }] },
  { id: 'SOLDIERS', side: 'BUY', bars: 3, used: false, name: apName('SOLDIERS'), candles: [{ o: 80, c: 60, h: 58, l: 84 }, { o: 72, c: 48, h: 46, l: 76 }, { o: 60, c: 34, h: 32, l: 64 }] },
  { id: 'CROWS', side: 'SELL', bars: 3, used: false, name: apName('CROWS'), candles: [{ o: 20, c: 40, h: 16, l: 42 }, { o: 32, c: 56, h: 30, l: 60 }, { o: 46, c: 72, h: 44, l: 76 }] },
  { id: 'INSIDE_UP', side: 'BUY', bars: 3, used: false, name: apName('INSIDE_UP'), candles: [{ o: 30, c: 76, h: 26, l: 80 }, { o: 70, c: 52, h: 50, l: 72 }, { o: 50, c: 22, h: 20, l: 52 }] },
  { id: 'INSIDE_DOWN', side: 'SELL', bars: 3, used: false, name: apName('INSIDE_DOWN'), candles: [{ o: 76, c: 30, h: 26, l: 80 }, { o: 36, c: 54, h: 32, l: 56 }, { o: 56, c: 84, h: 54, l: 88 }] },
];

function Drawing({ candles }: { candles: K[] }) {
  const t = useT();
  return (
    <svg viewBox="0 0 130 100" role="img" aria-label={t('how.d.aria')} className="how-svg" preserveAspectRatio="xMidYMid meet">
      {candles.map((k, i) => {
        const x = 26 + i * 32;
        const colour = k.c > k.o ? 'var(--neg)' : 'var(--pos)'; // y grows downward: a lower close height means the price rose
        return (
          <g key={i}>
            <line x1={x + 7} x2={x + 7} y1={k.h} y2={k.l} stroke={colour} strokeWidth={1.6} />
            <rect x={x} y={Math.min(k.o, k.c)} width={14} height={Math.max(2, Math.abs(k.o - k.c))} rx={2} fill={colour} fillOpacity={0.75} stroke={colour} />
          </g>
        );
      })}
    </svg>
  );
}

/** Reference of the 14 candle models from smart-money.trading: a picture, how it looks and what it tells. */
export function PatternCatalog() {
  const t = useT();
  return (
    <section className="how-card">
      <h3 className="how-h">{t('ap.title' as TranslationKey)}</h3>
      <p className="how-lead">{t('ap.lead' as TranslationKey)}</p>
      <div className="how-grid">
        {MODELS.map((m) => (
          <div key={m.id} className="how-card">
            <h4 className="how-h">{t(m.name)}</h4>
            <figure className="how-figure">
              <Drawing candles={m.candles} />
              <figcaption>
                <strong>{t(m.side === 'BUY' ? 'pg.buy' : 'pg.sell')}</strong> · {t('ap.bars' as TranslationKey, { n: m.bars })} · {t((m.used ? 'ap.used' : 'ap.ref') as TranslationKey)}
              </figcaption>
            </figure>
            <p>{t(`ap.d.${m.id}` as TranslationKey)}</p>
          </div>
        ))}
      </div>
      <p className="how-note">{t('ap.note' as TranslationKey)}</p>
    </section>
  );
}
