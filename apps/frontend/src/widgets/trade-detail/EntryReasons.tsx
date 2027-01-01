import type { ReactNode } from 'react';
import { Alert, Skeleton, Tag, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import type { KbBias, SnrAnalysis, SrSetup, ZsPattern, ZsZone } from '@troyka/strategy-engine';
import { useMarketStore } from '../../entities/market/model/store';
import type { Candle, FiboQmSetup } from '../../entities/strategy/model/types';
import type { TradeDTO } from '../../entities/trade/model/types';
import { getJson } from '../../shared/api/httpClient';
import { useT } from '../../shared/i18n';
import { priceText } from '../../shared/lib/instrument';
import { formatDateTime } from '../../shared/lib/time';
import { FiboQmDrawing } from '../fibo-qm-drawing/FiboQmDrawing';
import { SrZoneChart } from '../sr-zone-chart/SrZoneChart';
import { TradingChart, type ChartLevel, type Projector } from '../trading-chart/TradingChart';

type Why =
  | { kind: 'FIBO_QM'; candles: Candle[]; setup: FiboQmSetup }
  | { kind: 'SR_ZONE'; candles: Candle[]; setup: SrSetup }
  | { kind: 'CANDLES'; candles: Candle[]; timeframe: 'M5' | 'H1'; run: number[] }
  | { kind: 'ZONES'; candles: Candle[]; zones: ZsZone[]; zone: ZsZone | null; signalTime: number; pattern: ZsPattern | null; variant: 'DAY' | 'SCALP' | null; seconds: number }
  | { kind: 'BIAS'; candles: Candle[]; bias: KbBias; signalTime: number }
  | { kind: 'SNR'; candles: Candle[]; analysis: SnrAnalysis; signalTime: number; combined: boolean }
  | { kind: 'MARKS'; candles: Candle[]; seconds: number; signalTime: number; sweepTime: number | null; run: number[]; line: { from: { time: number; price: number }; to: { time: number; price: number } } | null }
  | { kind: 'TEXT'; text: string; setup: string | null; confidence: number | null }
  | { kind: 'NONE' };

const RED = '#ef5350';
const GREEN = '#26a69a';
const BLUE = '#5b9bff';
const GOLD = '#e0a62b';
const HEIGHT = 340;

/** Which picture of the pattern atlas (see PatternGuide) explains a signal candle. */
const SHAPE_OF: Record<string, 'HAMMER' | 'INVERTED_HAMMER' | 'ENGULFING' | 'HARAMI' | 'PIERCING' | 'DOJI_STAR' | 'TWEEZER' | 'SOLDIERS'> = {
  HAMMER: 'HAMMER', SHOOTING_STAR: 'HAMMER', INVERTED_HAMMER: 'INVERTED_HAMMER', HANGING_MAN: 'INVERTED_HAMMER',
  BULLISH_ENGULFING: 'ENGULFING', BEARISH_ENGULFING: 'ENGULFING', BULLISH_HARAMI: 'HARAMI', BEARISH_HARAMI: 'HARAMI',
  PIERCING_LINE: 'PIERCING', DARK_CLOUD_COVER: 'PIERCING', MORNING_DOJI_STAR: 'DOJI_STAR', EVENING_DOJI_STAR: 'DOJI_STAR',
  TWEEZER_BOTTOM: 'TWEEZER', TWEEZER_TOP: 'TWEEZER', THREE_SOLDIERS: 'SOLDIERS', THREE_CROWS: 'SOLDIERS',
};

const FRAME: Record<number, string> = { 300: 'M5', 900: 'M15', 1800: 'M30', 3600: 'H1', 14400: 'H4' };

/** The reasons of the entry: a drawing of what the strategy saw and the same in numbered words. */
export function EntryReasons({ trade }: { trade: TradeDTO }) {
  const t = useT();
  const timezone = useMarketStore((s) => s.timezone);
  const query = useQuery({
    queryKey: ['trade-why', trade.id],
    queryFn: () => getJson<Why>(`/api/trades/${trade.id}/why`),
    staleTime: Infinity,
  });
  const why = query.data;
  const price = (v: number) => priceText(v, trade.symbol);
  const time = (v: number) => formatDateTime(v, timezone);
  // The same moment in seconds only, to put on the chart marks so both charts of the trade can be compared.
  const hms = (v: number) => time(v).slice(-8);
  // Timeframe of the drawn candles and the moment of the signal candle (both only where the drawing shows a candle signal).
  let frame: string | null = null;
  let signalAt: number | null = null;
  const entryMark = { time: trade.confirmationTime, position: (trade.direction === 'BUY' ? 'belowBar' : 'aboveBar') as 'belowBar' | 'aboveBar', shape: (trade.direction === 'BUY' ? 'arrowUp' : 'arrowDown') as 'arrowUp' | 'arrowDown', color: BLUE, text: `${t('feed.entry')} ${hms(trade.confirmationTime)}` };
  const zone = (z: { top: number; bottom: number }) => `${price(z.bottom)} – ${price(z.top)}`;
  const buy = trade.direction === 'BUY';

  let drawing: ReactNode = null;
  let steps: string[] = [];

  if (why?.kind === 'FIBO_QM') {
    const s = why.setup;
    const l = s.levels;
    const levels: ChartLevel[] = [
      { price: s.oldLevel, color: RED, title: t(buy ? 'fibo.a.brokenHigh' : 'fibo.a.brokenLow'), lineStyle: 0 },
      { price: l.l1, color: BLUE, title: '1' },
      { price: l.l618, color: GOLD, title: '0.618' },
      { price: l.l50, color: GOLD, title: '0.5' },
      { price: l.l0, color: GOLD, title: '0' },
      { price: l.tp1, color: GREEN, title: '1.618' },
    ];
    drawing = <FiboQmDrawing candles={why.candles} setup={s} mode="analysis" levels={levels} symbol={trade.symbol} height={HEIGHT} />;
    steps = [
      t(buy ? 'why.fibo.trendBuy' : 'why.fibo.trendSell', { price: price(s.oldLevel), time: time(s.oldLevelTime) }),
      t(buy ? 'why.fibo.extremeBuy' : 'why.fibo.extremeSell', { price: price(s.fibZero), time: time(s.fibZeroTime) }),
      t('why.fibo.break', { time: time(s.signalCandle.time) }),
      t('why.fibo.zones', { imb: s.entries.imb ? zone(s.entries.imb) : '—', ob: s.entries.ob ? zone(s.entries.ob) : '—' }),
      t('why.fibo.entry', { entry: price(l.l1), stop: price(l.l0), tp1: price(l.tp1), tp2: price(l.tp2) }),
    ];
  } else if (why?.kind === 'SR_ZONE') {
    const s = why.setup;
    const levels: ChartLevel[] = [
      { price: trade.entryPrice, color: BLUE, title: t('feed.entry'), lineStyle: 0 },
      { price: s.stopLoss, color: RED, title: t('feed.stop') },
      { price: s.takeProfit, color: GREEN, title: 'TP' },
    ];
    drawing = (
      <SrZoneChart
        candles={why.candles}
        zones={s.zone ? [s.zone] : []}
        lines={[]}
        levels={levels}
        symbol={trade.symbol}
        height={HEIGHT}
        markers={[{ time: s.candleTime, position: buy ? 'belowBar' : 'aboveBar', shape: buy ? 'arrowUp' : 'arrowDown', color: GOLD, text: `${t(`sr.pattern.${s.pattern}` as const)} ${hms(s.candleTime)}` }, entryMark]}
      />
    );
    frame = 'M15';
    signalAt = s.candleTime;
    steps = [
      s.zone ? t(buy ? 'why.sr.zoneBuy' : 'why.sr.zoneSell', { zone: zone(s.zone), n: s.zone.touches }) : t('why.sr.retest'),
      t('why.sr.pattern', { pattern: t(`sr.pattern.${s.pattern}` as const), time: time(s.candleTime) }),
      t('why.sr.rr', { rr: s.riskReward.toFixed(1), stop: price(s.stopLoss), target: price(s.takeProfit) }),
      `${s.fibConfluence ? '✓' : '✗'} ${t('sr.fib')} · ${s.h1Confirmed ? '✓' : '✗'} ${t('sr.h1')}`,
    ];
  } else if (why?.kind === 'ZONES') {
    const tp = trade.takeProfit1;
    const levels: ChartLevel[] = [
      { price: trade.entryPrice, color: BLUE, title: t('feed.entry'), lineStyle: 0 },
      { price: trade.stopLoss, color: RED, title: t('feed.stop') },
      ...(tp !== null && tp !== undefined ? [{ price: tp, color: GREEN, title: 'TP' }] : []),
    ];
    const rects = ({ x, y, width }: Projector): ReactNode => (
      <g>
        {why.zones.map((z) => {
          const support = z.top <= trade.entryPrice + 1e-9 || (z.top + z.bottom) / 2 <= trade.entryPrice;
          const color = support ? GREEN : RED;
          return <rect key={`${z.scope}${z.bottom}`} x={x(0)} y={y(z.top)} width={width} height={Math.max(2, y(z.bottom) - y(z.top))} fill={color} fillOpacity={z === why.zone ? 0.2 : 0.09} stroke={color} strokeOpacity={0.55} strokeDasharray={z.scope === 'LOCAL' ? '5 4' : undefined} />;
        })}
      </g>
    );
    const at = why.candles.findIndex((c) => c.time <= why.signalTime && why.signalTime < c.time + why.seconds * 1000);
    drawing = (
      <TradingChart
        symbol={trade.symbol}
        candles={why.candles}
        levels={levels}
        drawing={rects}
        height={HEIGHT}
        markers={why.pattern ? [{ time: why.signalTime, position: buy ? 'belowBar' : 'aboveBar', shape: buy ? 'arrowUp' : 'arrowDown', color: GOLD, text: `${t(`zs.pattern.${why.pattern}` as const)} ${hms(why.signalTime)}` }, entryMark] : [entryMark]}
        focus={{ key: 1, from: Math.max(0, (at < 0 ? why.candles.length - 1 : at) - 60), to: Math.min(why.candles.length, (at < 0 ? why.candles.length - 1 : at) + 24) }}
      />
    );
    const hit = tp !== null && tp !== undefined && trade.exitPrice !== null && Math.abs(trade.exitPrice - tp) < Math.abs(trade.exitPrice - trade.stopLoss);
    frame = FRAME[why.seconds] ?? null;
    signalAt = why.pattern ? why.signalTime : null;
    steps = [
      ...(why.zone ? [t('why.zs.zone', { zone: zone(why.zone), scope: t(why.zone.scope === 'GLOBAL' ? 'why.zs.global' : 'why.zs.local'), n: why.zone.touches })] : []),
      why.variant === 'SCALP' && !why.pattern ? t('why.zs.scalp', { time: time(why.signalTime) }) : why.pattern ? t('why.zs.pattern', { pattern: t(`zs.pattern.${why.pattern}` as const), time: time(why.signalTime) }) : t('why.zs.candle', { time: time(why.signalTime) }),
      ...(tp !== null && tp !== undefined ? [t('why.zs.rr', { entry: price(trade.entryPrice), stop: price(trade.stopLoss), target: price(tp), rr: (Math.abs(tp - trade.entryPrice) / Math.max(1e-9, Math.abs(trade.entryPrice - trade.stopLoss))).toFixed(1) })] : []),
      ...(trade.exitTime !== null && trade.exitPrice !== null ? [t(hit ? 'why.zs.closedTp' : 'why.zs.closedSl', { price: price(trade.exitPrice), time: time(trade.exitTime) })] : []),
    ];
  } else if (why?.kind === 'SNR') {
    const c = why.analysis.candidate!;
    const tp = trade.takeProfit1;
    const hit = tp !== null && tp !== undefined && trade.exitPrice !== null && Math.abs(trade.exitPrice - tp) < Math.abs(trade.exitPrice - trade.stopLoss);
    const levels: ChartLevel[] = [
      { price: c.level, color: buy ? GREEN : RED, title: 'SNR', lineStyle: 1 },
      ...(c.sweepExtreme !== null ? [{ price: c.sweepExtreme, color: BLUE, title: 'SWEEP', lineStyle: 1 }] : []),
      ...(c.ob ? [{ price: c.ob.mid, color: GOLD, title: 'OB 50%', lineStyle: 1 }] : []),
      { price: trade.entryPrice, color: BLUE, title: t('feed.entry'), lineStyle: 0 },
      { price: trade.stopLoss, color: RED, title: t('feed.stop'), lineStyle: 0 },
      ...(tp !== null && tp !== undefined ? [{ price: tp, color: GREEN, title: 'TP', lineStyle: 0 }] : []),
    ];
    const ob = c.ob;
    const obAt = ob ? why.candles.findIndex((x) => x.time >= ob.time) : -1;
    const bands = ({ x, y, width }: Projector): ReactNode =>
      ob && obAt >= 0 ? <rect x={x(obAt)} y={y(ob.high)} width={Math.max(0, width - x(obAt))} height={Math.max(3, Math.abs(y(ob.low) - y(ob.high)))} fill={GOLD} fillOpacity={0.16} stroke={GOLD} strokeOpacity={0.5} /> : null;
    const at = why.candles.findIndex((x) => x.time === why.signalTime);
    drawing = (
      <TradingChart
        symbol={trade.symbol}
        candles={why.candles}
        levels={levels}
        drawing={bands}
        height={HEIGHT}
        markers={[{ time: why.signalTime, position: buy ? 'belowBar' : 'aboveBar', shape: buy ? 'arrowUp' : 'arrowDown', color: GOLD, text: `${t('feed.entry')} ${hms(why.signalTime)}` }]}
        focus={{ key: 1, from: Math.max(0, (at < 0 ? why.candles.length - 1 : at) - 50), to: Math.min(why.candles.length, (at < 0 ? why.candles.length - 1 : at) + 25) }}
      />
    );
    const a = why.analysis;
    const trendName = (v: 'UP' | 'DOWN' | null) => t(v === 'UP' ? 'sn.trend.UP' : v === 'DOWN' ? 'sn.trend.DOWN' : 'sn.trend.none');
    steps = [
      why.combined && a.daily
        ? t(buy ? 'why.kb.biasBuy' : 'why.kb.biasSell', { level: price(a.daily.sweepLevel), extreme: price(a.daily.extreme), shadow: price(a.daily.shadow) })
        : t('why.sn.trend', { d1: trendName(a.d1), h4: trendName(a.h4) }),
      t('why.sn.level', { level: price(c.level), touches: c.touches }),
      ...(c.sweepExtreme !== null ? [t('why.sn.sweep', { extreme: price(c.sweepExtreme) })] : []),
      ...(c.ob ? [t('why.sn.ob', { low: price(c.ob.low), high: price(c.ob.high), mid: price(c.ob.mid) })] : []),
      t('why.sn.candle', { time: time(why.signalTime) }),
      ...(tp !== null && tp !== undefined ? [t('why.zs.rr', { entry: price(trade.entryPrice), stop: price(trade.stopLoss), target: price(tp), rr: (Math.abs(tp - trade.entryPrice) / Math.max(1e-9, Math.abs(trade.entryPrice - trade.stopLoss))).toFixed(1) })] : []),
      ...(trade.exitTime !== null && trade.exitPrice !== null ? [t(hit ? 'why.zs.closedTp' : 'why.zs.closedSl', { price: price(trade.exitPrice), time: time(trade.exitTime) })] : []),
    ];
  } else if (why?.kind === 'BIAS') {
    const b = why.bias;
    const tp = trade.takeProfit1;
    const hit = tp !== null && tp !== undefined && trade.exitPrice !== null && Math.abs(trade.exitPrice - tp) < Math.abs(trade.exitPrice - trade.stopLoss);
    const levels: ChartLevel[] = [
      { price: b.structure, color: buy ? GREEN : RED, title: buy ? 'HIGH1' : 'LOW1', lineStyle: 1 },
      { price: b.eq, color: GOLD, title: 'EQ', lineStyle: 1 },
      { price: b.sweepLevel, color: BLUE, title: buy ? 'LOW1' : 'HIGH1', lineStyle: 1 },
      { price: trade.entryPrice, color: BLUE, title: t('feed.entry'), lineStyle: 0 },
      { price: trade.stopLoss, color: RED, title: t('feed.stop'), lineStyle: 0 },
      ...(tp !== null && tp !== undefined ? [{ price: tp, color: GREEN, title: 'TP', lineStyle: 0 }] : []),
    ];
    // The POI: the candle that made the extreme of the day, drawn from its time to the right edge.
    const poi = b.poi;
    const poiAt = poi ? why.candles.findIndex((c) => c.time >= poi.time) : -1;
    const bands = ({ x, y, width }: Projector): ReactNode =>
      poi && poiAt >= 0 ? <rect x={x(poiAt)} y={y(Math.max(poi.extreme, poi.edge))} width={Math.max(0, width - x(poiAt))} height={Math.max(3, Math.abs(y(poi.extreme) - y(poi.edge)))} fill={buy ? GREEN : RED} fillOpacity={0.16} stroke={buy ? GREEN : RED} strokeOpacity={0.5} /> : null;
    const at = why.candles.findIndex((c) => c.time === why.signalTime);
    drawing = (
      <TradingChart
        symbol={trade.symbol}
        candles={why.candles}
        levels={levels}
        drawing={bands}
        height={HEIGHT}
        markers={[{ time: why.signalTime, position: buy ? 'belowBar' : 'aboveBar', shape: buy ? 'arrowUp' : 'arrowDown', color: GOLD, text: `${t('feed.entry')} ${hms(why.signalTime)}` }]}
        focus={{ key: 1, from: Math.max(0, (at < 0 ? why.candles.length - 1 : at) - 70), to: Math.min(why.candles.length, (at < 0 ? why.candles.length - 1 : at) + 25) }}
      />
    );
    steps = [
      t(buy ? 'why.kb.biasBuy' : 'why.kb.biasSell', { level: price(b.sweepLevel), extreme: price(b.extreme), shadow: price(b.shadow) }),
      t('why.kb.eq', { eq: price(b.eq), structure: price(b.structure) }),
      t(buy ? 'why.kb.poiBuy' : 'why.kb.poiSell', { poi: `${price(Math.min(b.poi?.extreme ?? 0, b.poi?.edge ?? 0))} – ${price(Math.max(b.poi?.extreme ?? 0, b.poi?.edge ?? 0))}`, time: time(why.signalTime) }),
      ...(tp !== null && tp !== undefined ? [t('why.zs.rr', { entry: price(trade.entryPrice), stop: price(trade.stopLoss), target: price(tp), rr: (Math.abs(tp - trade.entryPrice) / Math.max(1e-9, Math.abs(trade.entryPrice - trade.stopLoss))).toFixed(1) })] : []),
      ...(trade.exitTime !== null && trade.exitPrice !== null ? [t(hit ? 'why.zs.closedTp' : 'why.zs.closedSl', { price: price(trade.exitPrice), time: time(trade.exitTime) })] : []),
    ];
  } else if (why?.kind === 'MARKS') {
    const targets = [trade.takeProfit1, trade.takeProfit2, trade.takeProfit3].filter((v, i, all): v is number => v !== null && v !== undefined && all.indexOf(v) === i);
    const stop = trade.initialStopLoss ?? trade.stopLoss;
    // What the row keeps in highDemand / lowDemand differs by strategy: see the engines' runners.
    const own: ChartLevel[] =
      trade.strategy === 'BANK_SWEEP' ? [{ price: trade.highDemand, color: GOLD, title: t('why.m.swing'), lineStyle: 1 }]
      : trade.strategy === 'TR_FIBO' ? [{ price: trade.highDemand, color: GOLD, title: '0.618', lineStyle: 1 }]
      : trade.strategy === 'SNR_STRATEGY' ? [
          { price: trade.movementStartPrice, color: GOLD, title: 'SnR', lineStyle: 1 },
          { price: trade.direction === 'BUY' ? trade.lowDemand : trade.highDemand, color: GOLD, title: trade.direction === 'BUY' ? 'LL' : 'UL', lineStyle: 2 },
        ]
      : [
          { price: trade.highDemand, color: GOLD, title: t('why.m.top'), lineStyle: 1 },
          { price: trade.lowDemand, color: GOLD, title: t('why.m.bottom'), lineStyle: 1 },
          ...(trade.strategy === 'BRAT_30' ? [{ price: trade.movementStartPrice, color: BLUE, title: t('why.m.grid'), lineStyle: 1 }] : []),
        ];
    const levels: ChartLevel[] = [
      ...own,
      { price: trade.entryPrice, color: BLUE, title: t('feed.entry'), lineStyle: 0 },
      { price: stop, color: RED, title: t('feed.stop'), lineStyle: 0 },
      ...targets.map((target, i) => ({ price: target, color: GREEN, title: targets.length > 1 ? `TP${i + 1}` : 'TP', lineStyle: 0 })),
    ];
    const at = why.candles.findIndex((c) => c.time === why.signalTime);
    const extra = ({ x, y, step }: Projector): ReactNode => {
      const run = why.run.map((time) => why.candles.findIndex((c) => c.time === time)).filter((i) => i >= 0);
      const from = why.line ? why.candles.findIndex((c) => c.time === why.line!.from.time) : -1;
      return (
        <g>
          {why.line && from >= 0 && <line x1={x(from)} y1={y(why.line.from.price)} x2={x(at)} y2={y(why.line.to.price)} stroke={GOLD} strokeWidth={2} />}
          {run.length > 0 && (
            <rect x={x(run[0]!) - step / 2 - 3} y={y(Math.max(...run.map((i) => why.candles[i]!.high))) - 6} width={step * run.length + 6} height={y(Math.min(...run.map((i) => why.candles[i]!.low))) - y(Math.max(...run.map((i) => why.candles[i]!.high))) + 12} rx={6} fill={GOLD} fillOpacity={0.14} stroke={GOLD} strokeWidth={1.5} />
          )}
        </g>
      );
    };
    const sweepMark = why.sweepTime !== null ? [{ time: why.sweepTime, position: (buy ? 'belowBar' : 'aboveBar') as 'belowBar' | 'aboveBar', shape: 'circle' as const, color: GOLD, text: 'SWEEP' }] : [];
    drawing = (
      <TradingChart
        symbol={trade.symbol}
        candles={why.candles}
        levels={levels}
        drawing={extra}
        height={HEIGHT}
        markers={[...sweepMark, entryMark]}
        focus={{ key: 1, from: Math.max(0, at - 60), to: trade.strategy === 'SNR_STRATEGY' ? why.candles.length : Math.min(why.candles.length, at + 25) }}
      />
    );
    frame = FRAME[why.seconds] ?? null;
    const first =
      trade.strategy === 'BANK_SWEEP' ? t(buy ? 'why.m.bsBuy' : 'why.m.bsSell', { level: price(trade.highDemand), extreme: price(trade.lowDemand) })
      : trade.strategy === 'TR_FIBO' ? t(buy ? 'why.m.trBuy' : 'why.m.trSell', { fib: price(trade.highDemand) })
      : trade.strategy === 'SNR_STRATEGY' ? t(buy ? 'why.m.sfBuy' : 'why.m.sfSell', { level: price(trade.movementStartPrice), limit: price(buy ? trade.lowDemand : trade.highDemand) })
      : trade.strategy === 'TROYKA_30' ? t('why.m.t30', { low: price(trade.lowDemand), high: price(trade.highDemand), level: price(trade.movementStartPrice) })
      : trade.strategy === 'BRAT_30' ? t('why.m.brat', { low: price(trade.lowDemand), high: price(trade.highDemand), level: price(trade.movementStartPrice) })
      : t(buy ? 'why.m.ztBuy' : 'why.m.ztSell', { zone: zone({ top: trade.highDemand, bottom: trade.lowDemand }) });
    steps = [
      first,
      t(trade.strategy === 'SNR_STRATEGY' ? 'why.m.sfMade' : 'why.m.candle', { time: time(why.signalTime) }),
      t('why.run.entry', { entry: price(trade.entryPrice), time: time(trade.confirmationTime) }),
      t('why.m.risk', { stop: price(stop), targets: targets.map(price).join(' / ') || '—' }),
    ];
  } else if (why?.kind === 'CANDLES') {
    const h1 = why.timeframe === 'H1';
    const levels: ChartLevel[] = [
      ...(h1 ? [] : [{ price: trade.highDemand, color: RED, title: t('strat.a.max') }, { price: trade.lowDemand, color: GOLD, title: t('strat.a.min') }]),
      { price: trade.entryPrice, color: BLUE, title: t('feed.entry'), lineStyle: 0 },
      { price: trade.initialStopLoss ?? (h1 ? trade.stopLoss : trade.movementStartPrice), color: RED, title: t('feed.stop'), lineStyle: 0 },
    ];
    // A frame around the three candles, each numbered.
    const frame = ({ x, y, step }: Projector): ReactNode => {
      const run = why.run.map((at) => why.candles.findIndex((c) => c.time === at)).filter((i) => i >= 0);
      if (run.length === 0) return null;
      const top = y(Math.max(...run.map((i) => why.candles[i]!.high)));
      const bottom = y(Math.min(...run.map((i) => why.candles[i]!.low)));
      return (
        <g>
          <rect x={x(run[0]!) - step / 2 - 3} y={top - 6} width={step * run.length + 6} height={bottom - top + 12} rx={6} fill={GOLD} fillOpacity={0.14} stroke={GOLD} strokeWidth={1.5} />
          {run.map((i, n) => (
            <text key={i} x={x(i)} y={top - 11} textAnchor="middle" fill={GOLD} fontSize={12} fontWeight={800}>
              {n + 1}
            </text>
          ))}
        </g>
      );
    };
    const first = why.candles.findIndex((c) => c.time === why.run[0]);
    drawing = (
      <TradingChart
        symbol={trade.symbol}
        candles={why.candles}
        levels={levels}
        drawing={frame}
        height={HEIGHT}
        focus={{ key: 1, from: Math.max(0, first - 30), to: Math.min(why.candles.length, first + 18) }}
      />
    );
    const stop = price(trade.initialStopLoss ?? (h1 ? trade.stopLoss : trade.movementStartPrice));
    steps = [
      t(buy ? 'why.run.up' : 'why.run.down', { tf: why.timeframe, time: time(trade.movementStartTime) }),
      ...(h1 ? [] : [t('why.run.range', { max: price(trade.highDemand), min: price(trade.lowDemand) })]),
      t('why.run.entry', { entry: price(trade.entryPrice), time: time(trade.confirmationTime) }),
      t(h1 ? 'why.run.stopH1' : 'why.run.stop', { stop }),
    ];
  }

  // Signal candle (its open) and entry (its close, or the touch itself) side by side, to compare with the trade chart above.
  if (signalAt !== null) steps = [...steps, t('why.times', { signal: time(signalAt), entry: time(trade.confirmationTime) })];

  return (
    <section>
      <Typography.Title level={5} style={{ marginTop: 0 }}>
        {t('why.title')}
      </Typography.Title>
      {query.isLoading ? (
        <Skeleton active paragraph={{ rows: 5 }} />
      ) : why?.kind === 'TEXT' ? (
        <>
          {why.setup && <Tag color="gold">{why.setup}</Tag>}
          {why.confidence !== null && <Tag>{why.confidence} / 5</Tag>}
          <Typography.Paragraph style={{ whiteSpace: 'pre-wrap', margin: '8px 0 0' }}>{why.text}</Typography.Paragraph>
        </>
      ) : !why || why.kind === 'NONE' ? (
        <Alert type="info" showIcon title={t('why.none')} />
      ) : (
        <>
          {frame && <Tag style={{ margin: '0 0 8px' }}>{frame}</Tag>}
          <div style={{ minWidth: 0, marginBottom: 12 }}>{drawing}</div>
          <ol style={{ margin: 0, paddingInlineStart: 20, display: 'grid', gap: 6 }}>
            {steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {why.kind === 'ZONES' && why.pattern && SHAPE_OF[why.pattern] && (
            <Alert
              style={{ marginTop: 12 }}
              type="info"
              showIcon
              title={t(`zs.pattern.${why.pattern}` as const)}
              description={
                <>
                  <div>
                    <strong>{t('pg.look')}: </strong>
                    {t(`pg.${SHAPE_OF[why.pattern]}.look` as const)}
                  </div>
                  <div>
                    <strong>{t('pg.why')}: </strong>
                    {t(`pg.${SHAPE_OF[why.pattern]}.why` as const)}
                  </div>
                </>
              }
            />
          )}
        </>
      )}
    </section>
  );
}
