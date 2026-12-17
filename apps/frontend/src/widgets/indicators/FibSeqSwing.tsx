import { useMemo, useState, type ReactNode } from 'react';
import { Alert, Card, Descriptions, InputNumber, Segmented, Space, Spin, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { FIB_SEQ_DEPTH, FIB_SEQ_RETEST_LIMIT, fibSeqSwing, type FibSeqResult } from '@troyka/strategy-engine';
import { useMarketStore } from '../../entities/market/model/store';
import type { Candle } from '../../entities/strategy/model/types';
import { getJson } from '../../shared/api/httpClient';
import { useT } from '../../shared/i18n';
import { fmt } from '../../pages/strategies/format';
import { TradingChart, type Projector } from '../trading-chart/TradingChart';
import { TIMEFRAMES, type Timeframe } from '../strategy-chart/StrategyChart';

const GREEN = '#3ddc97';
const RED = '#ff5d6c';
const GREY = '#9297a7';
/** Empty room to the right of the last candle, in candles (the labels sit there). */
const FUTURE = 14;
const SHOWN = 220;

/**
 * The indicator drawn over the candles: the zigzag (dashed), and the eight levels of the current leg, from the start of the leg to
 * the right edge. A level that candles crossed often is drawn brighter and thicker; the label shows the step number and the count.
 */
export function fibSeqMarkup(result: FibSeqResult, limit: number): ((p: Projector) => ReactNode) | undefined {
  if (!result.direction || !result.from) return undefined;
  const color = result.direction === 'UP' ? GREEN : RED;
  const startIndex = result.from.index;
  return ({ x, y, width }: Projector) => (
    <g>
      <polyline fill="none" stroke={GREY} strokeWidth={1.2} strokeDasharray="5 4" points={result.points.map((p) => `${x(p.index)},${y(p.price)}`).join(' ')} />
      {result.levels.map((l) => {
        const strength = Math.min(1, l.retests / Math.max(1, limit));
        const opacity = 0.35 + 0.65 * strength;
        const x1 = Math.max(0, x(startIndex));
        return (
          <g key={l.n}>
            <line x1={x1} y1={y(l.price)} x2={width} y2={y(l.price)} stroke={color} strokeOpacity={opacity} strokeWidth={1 + Math.floor(l.retests / 10)} />
            <text x={width - 6} y={y(l.price) - 4} textAnchor="end" fill={color} fillOpacity={Math.max(0.85, opacity)} fontSize={10} fontWeight={700}>
              {l.n}
              {l.retests > 0 ? ` ◆ ${l.retests}` : ''}
            </text>
          </g>
        );
      })}
    </g>
  );
}

/** «Fibonacci Sequence Swing» on the pair on screen, with its own timeframe switch and the two settings of the indicator. */
export function FibSeqSwing() {
  const t = useT();
  const symbol = useMarketStore((s) => s.symbol);
  const [tf, setTf] = useState<Timeframe>('M15');
  const [depth, setDepth] = useState(FIB_SEQ_DEPTH);
  const [limit, setLimit] = useState(FIB_SEQ_RETEST_LIMIT);
  const query = useQuery({
    queryKey: ['candles', tf, symbol],
    queryFn: () => getJson<Candle[]>('/api/candles', { tf, symbol }),
    refetchInterval: 10_000,
  });
  const candles = query.data ?? [];
  const result = useMemo(() => fibSeqSwing(candles, depth), [candles, depth]);
  const up = result.direction === 'UP';

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <Card size="small" title={t('ind.fib.title')} extra={<Typography.Text type="secondary">{tf}</Typography.Text>}>
        <div style={{ overflowX: 'auto', marginBottom: 8 }}>
          <Segmented<Timeframe> size="small" value={tf} onChange={setTf} options={TIMEFRAMES.map((value) => ({ value, label: value }))} />
        </div>
        <Space wrap style={{ marginBottom: 8 }}>
          <span>
            {t('ind.fib.depth')}: <InputNumber size="small" min={5} max={400} value={depth} onChange={(v) => setDepth(v ?? FIB_SEQ_DEPTH)} />
          </span>
          <span>
            {t('ind.fib.limit')}: <InputNumber size="small" min={1} max={200} value={limit} onChange={(v) => setLimit(v ?? FIB_SEQ_RETEST_LIMIT)} />
          </span>
        </Space>
        {query.isError && <Alert type="error" showIcon style={{ marginBottom: 8 }} title={t('chart.noCandles', { tf })} />}
        {!query.isLoading && candles.length > 0 && !result.direction && <Alert type="warning" showIcon style={{ marginBottom: 8 }} title={t('ind.fib.noLeg')} />}
        <Spin spinning={query.isLoading}>
          {/* Remounted per timeframe and pair so the visible range starts fresh. */}
          <TradingChart
            key={`${tf}-${symbol}`}
            candles={candles}
            levels={[]}
            drawing={fibSeqMarkup(result, limit)}
            include={result.levels.length > 0 ? [result.levels[0].price, result.levels[result.levels.length - 1].price] : undefined}
            focus={candles.length > 0 ? { key: 1, from: Math.max(0, candles.length - SHOWN), to: candles.length + FUTURE } : undefined}
          />
        </Spin>
      </Card>

      {result.direction && result.from && result.to && (
        <Card size="small" title={t('ind.fib.levelsTitle')}>
          <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
            {t(up ? 'ind.fib.legUp' : 'ind.fib.legDown', { from: fmt(result.from.price), to: fmt(result.to.price) })}
          </Typography.Paragraph>
          <Descriptions column={{ xs: 1, sm: 2, lg: 4 }} size="small" bordered>
            {[...result.levels]
              .sort((a, b) => b.price - a.price)
              .map((l) => (
                <Descriptions.Item key={l.n} label={<span style={{ color: up ? GREEN : RED }}>{l.n} / 21</span>}>
                  {fmt(l.price)} <Typography.Text type="secondary">({t('ind.fib.retests', { n: l.retests })})</Typography.Text>
                </Descriptions.Item>
              ))}
          </Descriptions>
        </Card>
      )}
      <Alert type="info" showIcon title={t('ind.fib.hint')} />
    </Space>
  );
}
