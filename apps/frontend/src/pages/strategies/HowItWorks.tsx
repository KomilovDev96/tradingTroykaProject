import { Collapse } from 'antd';
import { Link } from 'react-router-dom';
import type { StrategyId } from '../../entities/strategy/model/types';
import { useT, type TranslationKey } from '../../shared/i18n';
import { PatternGuide } from './PatternGuide';
import { PatternCatalog } from './PatternCatalog';

/** How many numbered texts each strategy has under its `how.<prefix>.*` keys (see ru.ts). */
const SHAPE: Record<StrategyId, { prefix: string; steps: number; stop: number; take: number; none: number }> = {
  TROYKA: { prefix: 'how.scalp', steps: 3, stop: 4, take: 1, none: 5 },
  TROYKA_H1: { prefix: 'how.h1', steps: 4, stop: 3, take: 2, none: 5 },
  AI: { prefix: 'how.ai', steps: 4, stop: 3, take: 2, none: 7 },
  AI_LONG: { prefix: 'how.aiLong', steps: 5, stop: 4, take: 3, none: 7 },
  FIBO_QM: { prefix: 'how.fibo', steps: 5, stop: 2, take: 2, none: 5 },
  SR_ZONE: { prefix: 'how.sr', steps: 5, stop: 2, take: 2, none: 5 },
  ZONA_SHAM: { prefix: 'how.zs', steps: 7, stop: 4, take: 3, none: 6 },
  TREND_FIBO: { prefix: 'how.tf', steps: 8, stop: 3, take: 3, none: 6 },
  DIAPAZON_OB: { prefix: 'how.do', steps: 7, stop: 3, take: 3, none: 6 },
  KUNLIK_BIAS: { prefix: 'how.kb', steps: 7, stop: 3, take: 3, none: 6 },
  SNR_KVAZIMODO: { prefix: 'how.sn', steps: 7, stop: 3, take: 3, none: 6 },
  BIAS_SNR: { prefix: 'how.bs', steps: 6, stop: 2, take: 2, none: 4 },
};

const keys = (prefix: string, part: string, n: number) =>
  Array.from({ length: n }, (_, i) => `${prefix}.${part}${i + 1}` as TranslationKey);

type LevelKind = 'entry' | 'stop' | 'tp' | 'moved';
interface Level {
  y: number;
  kind: LevelKind;
  label: TranslationKey;
}
interface Diagram {
  /** [open, close] in drawing coordinates (smaller y = higher price). */
  candles: [number, number][];
  /** Where price went after the entry, as an SVG polyline. */
  path: string;
  levels: Level[];
}

/** Illustrative geometry for a BUY example. Not real prices: the scale is arbitrary. */
const DIAGRAMS: Record<StrategyId, Diagram> = {
  TROYKA: {
    candles: [[170, 152], [152, 134], [134, 116]],
    path: '96,116 118,102 136,108 164,86 190,92 222,70',
    levels: [
      { y: 98, kind: 'moved', label: 'how.d.stopMoved' },
      { y: 116, kind: 'entry', label: 'how.d.entry' },
      { y: 170, kind: 'stop', label: 'how.d.stop' },
    ],
  },
  TROYKA_H1: {
    candles: [[172, 156], [156, 143], [143, 130]],
    path: '96,130 118,118 134,124 156,106 172,110 190,94 206,60 222,24',
    levels: [
      { y: 24, kind: 'tp', label: 'how.d.tp3' },
      { y: 58, kind: 'tp', label: 'how.d.tp2' },
      { y: 94, kind: 'tp', label: 'how.d.tp1' },
      { y: 106, kind: 'moved', label: 'how.d.step2' },
      { y: 118, kind: 'moved', label: 'how.d.step1' },
      { y: 130, kind: 'entry', label: 'how.d.entry' },
      { y: 176, kind: 'stop', label: 'how.d.stop' },
    ],
  },
  AI: {
    candles: [],
    path: '16,110 40,102 60,108 90,86 110,92 140,74 170,60 200,50',
    levels: [
      { y: 50, kind: 'tp', label: 'how.d.tp' },
      { y: 80, kind: 'moved', label: 'how.d.plus1r' },
      { y: 110, kind: 'entry', label: 'how.d.entry' },
      { y: 140, kind: 'stop', label: 'how.d.stop' },
    ],
  },
  AI_LONG: {
    candles: [],
    path: '16,84 36,96 60,110 90,98 120,76 140,82 170,48 200,20',
    levels: [
      { y: 20, kind: 'tp', label: 'how.d.tp3' },
      { y: 48, kind: 'tp', label: 'how.d.tp2' },
      { y: 76, kind: 'tp', label: 'how.d.tp1' },
      { y: 110, kind: 'entry', label: 'how.d.limit' },
      { y: 150, kind: 'stop', label: 'how.d.stop' },
    ],
  },
  // BUY geometry: downtrend, one candle's shadow breaks the last swing high, entries on the retrace, then 1.618 / 2.618.
  FIBO_QM: {
    candles: [[110, 134], [134, 150], [140, 104]],
    path: '96,90 118,112 140,98 158,90 190,56 222,18',
    levels: [
      { y: 18, kind: 'tp', label: 'how.d.prognoz' },
      { y: 56, kind: 'tp', label: 'how.d.garant' },
      { y: 90, kind: 'entry', label: 'how.d.level1' },
      { y: 104, kind: 'moved', label: 'how.d.oldHigh' },
      { y: 121, kind: 'moved', label: 'how.d.golden' },
      { y: 156, kind: 'stop', label: 'how.d.level0' },
    ],
  },
  // BUY geometry: price falls into support, a hammer forms there, the target is the resistance above.
  SR_ZONE: {
    candles: [[84, 104], [104, 122], [126, 118]],
    path: '72,118 96,104 112,110 140,82 160,88 196,56 222,40',
    levels: [
      { y: 40, kind: 'tp', label: 'how.d.resistance' },
      { y: 118, kind: 'entry', label: 'how.d.entry' },
      { y: 134, kind: 'moved', label: 'how.d.support' },
      { y: 158, kind: 'stop', label: 'how.d.stop' },
    ],
  },
  // BUY geometry: a candle signal at the support, the stop at its low, the target at the resistance above.
  ZONA_SHAM: {
    candles: [[84, 104], [104, 122], [126, 118]],
    path: '72,118 96,104 112,110 140,82 160,88 196,56 222,40',
    levels: [
      { y: 40, kind: 'tp', label: 'how.d.resistance' },
      { y: 118, kind: 'entry', label: 'how.d.entry' },
      { y: 134, kind: 'moved', label: 'how.d.support' },
      { y: 158, kind: 'stop', label: 'how.d.stop' },
    ],
  },
  // BUY geometry: a pull-back to the Fibonacci 0.5–0.618 after a new maximum, the stop under the signal candle, the target at the resistance.
  TREND_FIBO: {
    candles: [[84, 108], [108, 124], [128, 120]],
    path: '72,150 100,100 120,120 150,70 176,96 200,60 224,44',
    levels: [
      { y: 44, kind: 'tp', label: 'how.d.resistance' },
      { y: 110, kind: 'entry', label: 'how.d.entry' },
      { y: 134, kind: 'moved', label: 'how.d.support' },
      { y: 158, kind: 'stop', label: 'how.d.stop' },
    ],
  },
  // BUY geometry: price falls into the lower zone, a reversal candle forms there, the stop under the zone, the target at the centre L0.
  DIAPAZON_OB: {
    candles: [[120, 144], [146, 132], [134, 118]],
    path: '72,100 100,120 126,146 150,128 180,96 214,70',
    levels: [
      { y: 70, kind: 'tp', label: 'how.d.centre' },
      { y: 132, kind: 'entry', label: 'how.d.entry' },
      { y: 158, kind: 'stop', label: 'how.d.stop' },
    ],
  },
  // BUY geometry: a shadow under the previous low, a rise over the equilibrium, a pull-back to the POI, the stop under it, the target at the previous high.
  KUNLIK_BIAS: {
    candles: [[142, 156], [150, 138], [140, 126]],
    path: '72,100 96,132 112,158 140,96 170,70 196,112 214,140 232,60',
    levels: [
      { y: 52, kind: 'tp', label: 'how.d.resistance' },
      { y: 138, kind: 'entry', label: 'how.d.entry' },
      { y: 168, kind: 'stop', label: 'how.d.stop' },
    ],
  },
  // BUY geometry: a sweep under a fresh support, a quick return, a pull-back to the middle of the order block, the stop under the sweep, the target at the nearest liquidity.
  SNR_KVAZIMODO: {
    candles: [[130, 150], [150, 136], [140, 124]],
    path: '72,60 100,92 130,150 150,126 176,140 204,96 232,52',
    levels: [
      { y: 52, kind: 'tp', label: 'how.d.resistance' },
      { y: 138, kind: 'entry', label: 'how.d.entry' },
      { y: 122, kind: 'moved', label: 'how.d.support' },
      { y: 164, kind: 'stop', label: 'how.d.stop' },
    ],
  },
  BIAS_SNR: {
    candles: [[130, 150], [150, 136], [140, 124]],
    path: '72,60 100,92 130,150 150,126 176,140 204,96 232,52',
    levels: [
      { y: 52, kind: 'tp', label: 'how.d.resistance' },
      { y: 138, kind: 'entry', label: 'how.d.entry' },
      { y: 122, kind: 'moved', label: 'how.d.support' },
      { y: 164, kind: 'stop', label: 'how.d.stop' },
    ],
  },
};

/** Fibo QM trades both ways: its sell example is the buy one turned upside down. */
function upsideDown(d: (typeof DIAGRAMS)[StrategyId]): (typeof DIAGRAMS)[StrategyId] {
  const flip = (y: number) => 174 - y;
  return {
    candles: d.candles.map(([o, c]) => [flip(o), flip(c)] as (typeof d.candles)[number]),
    path: d.path.split(' ').map((p) => p.split(',')).map(([x, y]) => `${x},${flip(Number(y))}`).join(' '),
    levels: d.levels.map((l) => ({ ...l, y: flip(l.y), label: l.label === 'how.d.oldHigh' ? 'how.d.oldLow' : l.label === 'how.d.support' ? 'how.d.resistance' : l.label === 'how.d.resistance' ? 'how.d.support' : l.label })),
  };
}

function ExampleDiagram({ strategy, side }: { strategy: StrategyId; side?: 'BUY' | 'SELL' }) {
  const t = useT();
  const d = side === 'SELL' ? upsideDown(DIAGRAMS[strategy]) : DIAGRAMS[strategy];
  const [startX, startY] = d.path.split(' ')[0].split(',');
  return (
    <figure className="how-figure">
      <svg viewBox="0 0 320 190" role="img" aria-label={t('how.d.aria')} className="how-svg" preserveAspectRatio="xMidYMid meet">
        {d.levels.map((l) => (
          <g key={l.label} className={`how-level how-level--${l.kind}`}>
            <line x1={6} x2={226} y1={l.y} y2={l.y} />
            <text x={232} y={l.y + 3.5}>
              {t(l.label)}
            </text>
          </g>
        ))}
        {d.candles.map(([o, c], i) => {
          const x = 24 + i * 24;
          const top = Math.min(o, c);
          return (
            <g key={i} className="how-candle">
              <line x1={x + 6} x2={x + 6} y1={top - 6} y2={Math.max(o, c) + 6} />
              <rect x={x} y={top} width={12} height={Math.abs(o - c)} rx={2} />
            </g>
          );
        })}
        <polyline className="how-path" points={d.path} />
        <circle className="how-dot" cx={startX} cy={startY} r={4} />
      </svg>
      <figcaption>
        {side && <strong>{t(side === 'BUY' ? 'strat.e.buy' : 'strat.e.sell')}. </strong>}
        {t('how.exampleNote')}
      </figcaption>
    </figure>
  );
}

function List({ items, kind }: { items: TranslationKey[]; kind: 'steps' | 'dots' | 'cross' }) {
  const t = useT();
  const Tag = kind === 'steps' ? 'ol' : 'ul';
  return (
    <Tag className={`how-list how-list--${kind}`}>
      {items.map((k) => (
        <li key={k}>{t(k)}</li>
      ))}
    </Tag>
  );
}

/** The full explanation shown on the strategy's «How it works» tab. Every number comes from the strategy engine / backend code. */
export function HowItWorks({ strategy }: { strategy: StrategyId }) {
  const t = useT();
  const s = SHAPE[strategy];
  return (
    <div className="how">
      <section className="how-card how-card--lead">
        <h3 className="how-h">{t('how.catches')}</h3>
        <p className="how-lead">{t(`${s.prefix}.catches` as TranslationKey)}</p>
      </section>

      <section className="how-card">
        <h3 className="how-h">{t('how.entry')}</h3>
        <List kind="steps" items={keys(s.prefix, 's', s.steps)} />
      </section>

      <div className="how-grid">
        <section className="how-card">
          <h3 className="how-h">{t('how.stop')}</h3>
          <List kind="dots" items={keys(s.prefix, 'stop', s.stop)} />
        </section>
        <section className="how-card">
          <h3 className="how-h">{t('how.take')}</h3>
          <List kind="dots" items={keys(s.prefix, 'take', s.take)} />
        </section>
      </div>

      <section className="how-card">
        <h3 className="how-h">{t('how.example')}</h3>
        {strategy === 'FIBO_QM' || strategy === 'SR_ZONE' || strategy === 'ZONA_SHAM' || strategy === 'TREND_FIBO' || strategy === 'DIAPAZON_OB' || strategy === 'KUNLIK_BIAS' || strategy === 'SNR_KVAZIMODO' || strategy === 'BIAS_SNR' ? (
          <>
            <ExampleDiagram strategy={strategy} side="BUY" />
            <ExampleDiagram strategy={strategy} side="SELL" />
          </>
        ) : (
          <ExampleDiagram strategy={strategy} />
        )}
      </section>

      {(strategy === 'ZONA_SHAM' || strategy === 'TREND_FIBO' || strategy === 'DIAPAZON_OB') && (
        <>
          <PatternGuide />
          <PatternCatalog />
        </>
      )}

      <section className="how-card">
        <h3 className="how-h">{t('how.none')}</h3>
        <List kind="cross" items={keys(s.prefix, 'none', s.none)} />
      </section>

      <section className="how-risk" role="note">
        <strong>{t('how.risk.title')}</strong>
        <span>{t('how.risk.text')}</span>
      </section>
    </div>
  );
}

/** Compact expandable on the strategy card: the first three steps and a link to the full tab. */
export function HowItWorksCompact({ strategy, link }: { strategy: StrategyId; link: boolean }) {
  const t = useT();
  const s = SHAPE[strategy];
  return (
    <Collapse
      ghost
      size="small"
      className="how-collapse"
      items={[
        {
          key: 'how',
          label: t('how.short'),
          children: (
            <div className="how-compact">
              <List kind="steps" items={keys(s.prefix, 's', 3)} />
              {link && (
                <Link to={`/strategies/${strategy}?tab=how`} className="how-more">
                  {t('how.seeFull')} →
                </Link>
              )}
            </div>
          ),
        },
      ]}
    />
  );
}
