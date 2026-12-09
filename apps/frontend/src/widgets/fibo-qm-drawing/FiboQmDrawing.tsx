import { useEffect, useRef, useState } from 'react';
import type { Candle, FiboQmSetup } from '../../entities/strategy/model/types';
import { useT } from '../../shared/i18n';

/**
 * The Fibo QM chart as it is drawn by hand: candles plus the markup. `analysis` draws the downtrend,
 * LOW / LOWER LOW, the broken swing, the Fibonacci bands and IMB / OB; `entries` draws the five entry
 * points and the exit. Plain SVG, because price-line charts can't draw trend lines, circles or boxes.
 */
interface Props {
  candles: Candle[];
  setup: FiboQmSetup;
  mode: 'analysis' | 'entries';
  entryTimes?: (number | null)[] | null;
  /** Candle that reached TP1, where half of the position closes. */
  tp1Time?: number | null;
  exit?: { time: number; price: number; reason: 'TAKE_PROFIT' | 'STOP_LOSS' | 'BREAKEVEN' } | null;
  /** Live price: drawn as a line across the chart while the position is not over. */
  currentPrice?: number | null;
}

const HEIGHT = 440;
const AXIS = 96;
/** Candles shown before the first drawn swing, the most shown in total, and the empty room on the right. */
const LEAD = 4;
const MAX_CANDLES = 90;
const FUTURE = 6;
const UP = '#3ddc97';
const DOWN = '#ff5d6c';
const BLUE = '#5b9bff';
const GOLD = '#e0a62b';
const OB_COLOR = '#9254de';
const IMB_COLOR = '#13c2c2';

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, entry.contentRect.width)));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

export function FiboQmDrawing({ candles, setup, mode, entryTimes = null, tp1Time = null, exit = null, currentPrice = null }: Props) {
  const t = useT();
  const [ref, width] = useWidth();
  const buy = setup.direction === 'BUY';
  // A backend that has not been restarted yet sends a setup without the drawing points.
  const outdated = !setup.priorHigh || !setup.priorLow;
  const indexOf = (time: number) => candles.findIndex((c) => c.time === time);

  const drawnFrom = outdated ? -1 : indexOf(Math.min(setup.priorHigh.time, setup.priorLow.time));
  const signal = indexOf(setup.signalCandle.time);
  const last = exit ? indexOf(exit.time) : tp1Time !== null ? indexOf(tp1Time) : signal;
  const start = Math.max(0, (drawnFrom < 0 ? signal - 30 : drawnFrom) - LEAD, Math.min(candles.length, Math.max(signal, last) + 24) - MAX_CANDLES);
  const view = candles.slice(start, start + MAX_CANDLES);
  if (outdated || signal < 0 || view.length === 0) return <div ref={ref} />;

  const l = setup.levels;
  const prices = [...view.flatMap((c) => [c.high, c.low]), l.l0, l.tp1, l.tp2, ...(currentPrice !== null ? [currentPrice] : [])];
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const pad = (max - min) * 0.06 || 1;
  const plot = width - AXIS;
  const step = plot / (view.length + FUTURE);
  const x = (i: number) => (i - start + 0.5) * step;
  const y = (price: number) => ((max + pad - price) / (max - min + 2 * pad)) * HEIGHT;
  const xt = (time: number) => x(indexOf(time));
  const body = Math.max(2, step * 0.62);
  const fibFrom = x(signal);

  /** A band between two prices from `from` to the right edge of the plot. */
  const band = (a: number, b: number, color: string, opacity: number, from = fibFrom) => (
    <rect x={from} y={Math.min(y(a), y(b))} width={Math.max(0, plot - from)} height={Math.abs(y(a) - y(b))} fill={color} opacity={opacity} />
  );
  const levelLine = (price: number, label: string, color: string, dashed = false) => (
    <g key={label}>
      <line x1={fibFrom} x2={plot} y1={y(price)} y2={y(price)} stroke={color} strokeWidth={1.2} strokeDasharray={dashed ? '5 4' : undefined} />
      <text x={plot + 6} y={y(price) + 4} fill={color} fontSize={11} fontWeight={600}>
        {label} · {price.toFixed(2)}
      </text>
    </g>
  );
  /** Trend line through two swings, extended to the breaking candle. */
  const trend = (a: { time: number; price: number }, b: { time: number; price: number }) => {
    const ia = indexOf(a.time);
    const ib = indexOf(b.time);
    if (ia < 0 || ib <= ia) return null;
    const end = Math.max(ib, signal);
    return <line x1={x(ia)} y1={y(a.price)} x2={x(end)} y2={y(a.price + ((b.price - a.price) * (end - ia)) / (ib - ia))} stroke="currentColor" strokeWidth={1.4} opacity={0.75} />;
  };
  const circle = (time: number, price: number, label: string, below: boolean) =>
    indexOf(time) < 0 ? null : (
      <g>
        <circle cx={xt(time)} cy={y(price)} r={11} fill="none" stroke="currentColor" strokeWidth={1.4} />
        <text x={xt(time)} y={y(price) + (below ? 26 : -17)} textAnchor="middle" fill="currentColor" fontSize={11} fontWeight={700}>
          {label}
        </text>
      </g>
    );
  const zone = (z: { top: number; bottom: number } | null, color: string, label: string) => {
    if (!z) return null;
    const from = setup.hammer && indexOf(setup.hammer.time) >= 0 ? xt(setup.hammer.time) : fibFrom;
    const to = Math.min(plot, fibFrom + step * 14);
    return (
      <g>
        <rect x={from} y={y(z.top)} width={Math.max(0, to - from)} height={Math.max(2, y(z.bottom) - y(z.top))} fill={color} fillOpacity={0.22} stroke={color} />
        <text x={to + 4} y={(y(z.top) + y(z.bottom)) / 2 + 4} fill={color} fontSize={11} fontWeight={700}>
          {label}
        </text>
      </g>
    );
  };

  /** Full-width zone of one candle: shadow tip to body edge, on its upper (`top`) or lower side. SELL swaps the roles. */
  const wideZone = (time: number, upper: boolean, label: string) => {
    const c = candles[indexOf(time)];
    if (!c) return null;
    const top = upper === buy ? c.high : Math.min(c.open, c.close);
    const bottom = upper === buy ? Math.max(c.open, c.close) : c.low;
    const color = upper === buy ? DOWN : UP;
    return (
      <g>
        <rect x={0} y={y(top)} width={plot} height={Math.max(4, y(bottom) - y(top))} fill={color} fillOpacity={0.14} stroke={color} strokeOpacity={0.6} />
        <text x={6} y={upper === buy ? y(top) - 4 : y(top) + Math.max(4, y(bottom) - y(top)) + 12} fill={color} fontSize={11} fontWeight={700}>
          {label}
        </text>
      </g>
    );
  };

  const edge = (z: { top: number; bottom: number } | null) => (z ? (buy ? z.top : z.bottom) : null);
  const points = [setup.entries.main, setup.entries.fib50, setup.entries.fib618, edge(setup.entries.imb), edge(setup.entries.ob)];

  return (
    <div ref={ref} style={{ width: '100%' }}>
      <svg width={width} height={HEIGHT} role="img" aria-label={t(mode === 'analysis' ? 'fibo.d.analysisTitle' : 'fibo.d.entriesTitle')} style={{ display: 'block' }}>
        {mode === 'analysis' && (
          <g>
            {wideZone(setup.priorHigh.time, true, t(buy ? 'fibo.d.resistance' : 'fibo.d.support'))}
            {wideZone(setup.fibZeroTime, false, t(buy ? 'fibo.d.support' : 'fibo.d.resistance'))}
          </g>
        )}
        {band(l.l0, l.l50, BLUE, 0.1)}
        {band(l.l50, l.l618, DOWN, 0.2)}
        {band(l.l618, l.l1, GOLD, 0.2)}
        {band(l.l1, l.tp1, BLUE, 0.07)}

        {view.map((c, k) => {
          const cx = x(start + k);
          const color = c.close >= c.open ? UP : DOWN;
          return (
            <g key={c.time}>
              <line x1={cx} x2={cx} y1={y(c.high)} y2={y(c.low)} stroke={color} />
              <rect x={cx - body / 2} y={y(Math.max(c.open, c.close))} width={body} height={Math.max(1, Math.abs(y(c.open) - y(c.close)))} fill={color} />
            </g>
          );
        })}

        {levelLine(l.tp2, mode === 'entries' ? 'TP2 2.618' : '2.618', UP, true)}
        {levelLine(l.tp1, mode === 'entries' ? 'TP1 1.618' : '1.618', UP)}
        {levelLine(l.l1, mode === 'entries' ? `${t('fibo.d.entry')} 1` : '1', BLUE)}
        {levelLine(l.l618, '0.618', GOLD, true)}
        {levelLine(l.l50, '0.5', GOLD, true)}
        {levelLine(l.l0, mode === 'entries' ? `${t('fibo.d.stop')} 0` : '0', DOWN)}
        {/* The grid's other lines, for reading only — the rules don't use them. */}
        {[0.236, 0.382, 0.786].map((k) => {
          const price = l.l0 + k * (l.l1 - l.l0);
          return (
            <g key={k} opacity={0.55}>
              <line x1={fibFrom} x2={plot} y1={y(price)} y2={y(price)} stroke={BLUE} strokeWidth={0.8} />
              <text x={plot - 4} y={y(price) - 3} textAnchor="end" fill={BLUE} fontSize={10}>
                {k}
              </text>
            </g>
          );
        })}

        {mode === 'analysis' ? (
          <g>
            {trend(setup.priorHigh, { time: setup.oldLevelTime, price: setup.oldLevel })}
            {trend(setup.priorLow, { time: setup.fibZeroTime, price: setup.fibZero })}
            {indexOf(setup.oldLevelTime) >= 0 && <line x1={xt(setup.oldLevelTime)} x2={x(signal)} y1={y(setup.oldLevel)} y2={y(setup.oldLevel)} stroke={DOWN} strokeWidth={1.4} strokeDasharray="3 3" />}
            {circle(setup.priorLow.time, setup.priorLow.price, buy ? 'LOW' : 'HIGH', buy)}
            {circle(setup.fibZeroTime, setup.fibZero, buy ? 'LOWER LOW' : 'HIGHER HIGH', buy)}
            {circle(setup.oldLevelTime, setup.oldLevel, '', !buy)}
            <text x={x(signal)} y={y(setup.fibOne) + (buy ? -10 : 18)} textAnchor="middle" fill="currentColor" fontSize={11} fontWeight={700}>
              {t('fibo.d.broken')} {buy ? '↑' : '↓'}
            </text>
            {zone(setup.entries.imb, IMB_COLOR, 'IMB')}
            {zone(setup.entries.ob, OB_COLOR, 'OB')}
          </g>
        ) : (
          <g>
            {points.map((price, i) => {
              if (price === null) return null;
              const time = entryTimes?.[i] ?? null;
              const hit = time !== null && indexOf(time) >= 0;
              // Not reached yet: parked in the empty room on the right, side by side so they don't overlap.
              const cx = hit ? xt(time) : plot - 10 - (i % 3) * 19;
              const color = i === 0 ? BLUE : i < 3 ? GOLD : i === 3 ? IMB_COLOR : OB_COLOR;
              return (
                <g key={i}>
                  {i > 2 && <line x1={fibFrom} x2={plot} y1={y(price)} y2={y(price)} stroke={color} strokeDasharray="2 4" />}
                  <circle cx={cx} cy={y(price)} r={8.5} fill={hit ? color : 'transparent'} stroke={color} strokeWidth={1.8} />
                  <text x={cx} y={y(price) + 3.8} textAnchor="middle" fill={hit ? '#0b1020' : color} fontSize={11} fontWeight={800}>
                    {i + 1}
                  </text>
                  {hit && i === 0 && (
                    <text x={cx} y={y(price) + (buy ? 24 : -14)} textAnchor="middle" fill={BLUE} fontSize={12} fontWeight={800}>
                      {t('fibo.d.entry')} {price.toFixed(2)}
                    </text>
                  )}
                </g>
              );
            })}
            {tp1Time !== null && indexOf(tp1Time) >= 0 && (
              <g>
                {/* The stop after TP1: along the entry price until the position ends. */}
                <line x1={xt(tp1Time)} x2={exit ? Math.max(xt(exit.time), xt(tp1Time) + 24) : plot} y1={y(setup.entries.main)} y2={y(setup.entries.main)} stroke={DOWN} strokeWidth={2.5} strokeDasharray="7 4" />
                <text x={xt(tp1Time) + 6} y={y(setup.entries.main) + (buy ? 14 : -7)} fill={DOWN} fontSize={11} fontWeight={700}>
                  {t('fibo.d.beStop')}
                </text>
                <circle cx={xt(tp1Time)} cy={y(setup.takeProfit1)} r={8} fill={UP} />
                <text x={xt(tp1Time)} y={y(setup.takeProfit1) + (buy ? -13 : 21)} textAnchor="middle" fill={UP} fontSize={12} fontWeight={800}>
                  TP1 · 50%
                </text>
              </g>
            )}
            {exit && indexOf(exit.time) >= 0 && (
              <g>
                <circle cx={xt(exit.time)} cy={y(exit.price)} r={10} fill={exit.reason === 'TAKE_PROFIT' ? UP : DOWN} />
                <text x={xt(exit.time)} y={y(exit.price) + 4} textAnchor="middle" fill="#0b1020" fontSize={12} fontWeight={800}>
                  {exit.reason === 'TAKE_PROFIT' ? '✓' : '✕'}
                </text>
                <text x={xt(exit.time)} y={y(exit.price) + (exit.reason === 'TAKE_PROFIT' === buy ? -16 : 26)} textAnchor="middle" fill={exit.reason === 'TAKE_PROFIT' ? UP : DOWN} fontSize={12} fontWeight={800}>
                  {t(exit.reason === 'TAKE_PROFIT' ? 'fibo.d.exitTp' : exit.reason === 'BREAKEVEN' ? 'fibo.d.exitBe' : 'fibo.d.exitStop')}
                </text>
              </g>
            )}
          </g>
        )}
        {currentPrice !== null && !exit && (
          <g>
            <line x1={0} x2={plot} y1={y(currentPrice)} y2={y(currentPrice)} stroke="currentColor" strokeWidth={1.2} strokeDasharray="2 3" opacity={0.9} />
            <rect x={plot + 2} y={y(currentPrice) - 9} width={AXIS - 4} height={18} rx={3} fill="currentColor" opacity={0.16} />
            <text x={plot + 6} y={y(currentPrice) + 4} fill="currentColor" fontSize={11} fontWeight={800}>
              {t('fibo.d.price')} {currentPrice.toFixed(2)}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
