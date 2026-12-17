import { useMemo, useState, type ReactNode } from 'react';
import { Alert, Card, Descriptions, InputNumber, Segmented, Space, Spin, Typography } from 'antd';
import { TR_FIBO_SWING, TR_FIBO_TP, trTrendFibo, type TrFiboResult } from '@troyka/strategy-engine';
import type { Candle } from '../../entities/strategy/model/types';
import { useT } from '../../shared/i18n';
import { fmt } from '../../pages/strategies/format';
import { TradingChart, type ChartMarker, type Projector } from '../trading-chart/TradingChart';
import { TIMEFRAMES, type Timeframe } from '../strategy-chart/StrategyChart';
import { useIndicatorCandles } from './useIndicatorCandles';

const GREEN = '#089981';
const RED = '#f23645';
const YELLOW = '#f5c518';
const ORANGE = '#ff9800';
const TEAL = '#26a69a';
const BLUE = '#2962ff';
const FUTURE = 14;
const SHOWN = 200;

/** The two trend lines (to 6 candles past the last one) and the Fibonacci of the last mark, from its candle to the right edge. */
export function trFiboMarkup(result: TrFiboResult, last: number, t: (key: 'ind.tr.stop' | 'ind.tr.entry' | 'ind.tr.fibo618') => string, showFibo = true): ((p: Projector) => ReactNode) | undefined {
  const { bearLine, bullLine } = result;
  const trade = showFibo ? result.trade : null;
  if (!bearLine && !bullLine && !trade) return undefined;
  const end = last + 6;
  return ({ x, y, width }: Projector) => (
    <g>
      {[
        { line: bearLine, color: RED },
        { line: bullLine, color: GREEN },
      ].map(({ line, color }) =>
        line ? <line key={color} x1={x(line.index)} y1={y(line.price)} x2={x(end)} y2={y(line.price + line.slope * (end - line.index))} stroke={color} strokeWidth={2} /> : null,
      )}
      {trade &&
        [
          { price: trade.stop, color: RED, label: `${t('ind.tr.stop')} (0)`, dash: undefined as string | undefined },
          { price: trade.fibo618, color: ORANGE, label: t('ind.tr.fibo618'), dash: '2 3' },
          { price: trade.entry, color: YELLOW, label: `${t('ind.tr.entry')} (1)`, dash: undefined },
          { price: trade.tp1, color: GREEN, label: `TP1 (${TR_FIBO_TP[0]})`, dash: '6 4' },
          { price: trade.tp2, color: TEAL, label: `TP2 (${TR_FIBO_TP[1]})`, dash: undefined },
          { price: trade.tp3, color: BLUE, label: `TP3 (${TR_FIBO_TP[2]})`, dash: undefined },
        ].map((l) => (
          <g key={l.label}>
            <line x1={Math.max(0, x(trade.index))} y1={y(l.price)} x2={width} y2={y(l.price)} stroke={l.color} strokeWidth={l.dash === '2 3' ? 1 : 1.6} strokeDasharray={l.dash} />
            <text x={width - 6} y={y(l.price) - 4} textAnchor="end" fill={l.color} fontSize={10} fontWeight={700}>
              {l.label}
            </text>
          </g>
        ))}
    </g>
  );
}

/** The BUY / SELL marks of the indicator as chart markers. */
export function trFiboMarkers(result: TrFiboResult): ChartMarker[] {
  return result.signals.map((s) => ({
    time: s.time,
    position: s.direction === 'BUY' ? 'belowBar' : 'aboveBar',
    shape: s.direction === 'BUY' ? 'arrowUp' : 'arrowDown',
    color: s.direction === 'BUY' ? GREEN : RED,
    text: s.direction === 'BUY' ? 'TR BUY' : 'TR SELL',
  }));
}

/** «TR Trend Fibo» on the pair on screen: trend lines through the swing points, a mark where one is broken, and the Fibonacci of the last mark. */
export function TrTrendFibo() {
  const t = useT();
  const [tf, setTf] = useState<Timeframe>('M15');
  const [swing, setSwing] = useState(TR_FIBO_SWING);
  const { symbol, candles, isLoading, isError } = useIndicatorCandles(tf);
  const result = useMemo(() => trTrendFibo(candles as Candle[], swing), [candles, swing]);
  const markers = useMemo(() => trFiboMarkers(result), [result]);
  const trade = result.trade;
  const rows = trade
    ? [
        { label: `TP3 (${TR_FIBO_TP[2]})`, price: trade.tp3, color: BLUE },
        { label: `TP2 (${TR_FIBO_TP[1]})`, price: trade.tp2, color: TEAL },
        { label: `TP1 (${TR_FIBO_TP[0]})`, price: trade.tp1, color: GREEN },
        { label: `${t('ind.tr.entry')} (1)`, price: trade.entry, color: YELLOW },
        { label: t('ind.tr.fibo618'), price: trade.fibo618, color: ORANGE },
        { label: `${t('ind.tr.stop')} (0)`, price: trade.stop, color: RED },
      ]
    : [];

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <Card size="small" title={t('ind.tr.title')} extra={<Typography.Text type="secondary">{tf}</Typography.Text>}>
        <div style={{ overflowX: 'auto', marginBottom: 8 }}>
          <Segmented<Timeframe> size="small" value={tf} onChange={setTf} options={TIMEFRAMES.map((value) => ({ value, label: value }))} />
        </div>
        <Space wrap style={{ marginBottom: 8 }}>
          <span>
            {t('ind.tr.swing')}: <InputNumber size="small" min={3} max={50} value={swing} onChange={(v) => setSwing(v ?? TR_FIBO_SWING)} />
          </span>
        </Space>
        {isError && <Alert type="error" showIcon style={{ marginBottom: 8 }} title={t('chart.noCandles', { tf })} />}
        {!isLoading && candles.length > 0 && !result.bearLine && !result.bullLine && !trade && <Alert type="info" showIcon style={{ marginBottom: 8 }} title={t('ind.tr.noLines')} />}
        <Spin spinning={isLoading}>
          <TradingChart
            key={`${tf}-${symbol}`}
            candles={candles}
            levels={[]}
            markers={markers}
            drawing={trFiboMarkup(result, candles.length - 1, t)}
            include={trade ? [trade.stop, trade.tp2] : undefined}
            focus={candles.length > 0 ? { key: 1, from: Math.max(0, candles.length - SHOWN), to: candles.length + FUTURE } : undefined}
          />
        </Spin>
      </Card>

      {trade && (
        <Card size="small" title={t('ind.tr.levelsTitle')}>
          <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
            {t(trade.direction === 'BUY' ? 'ind.tr.lastBuy' : 'ind.tr.lastSell', { price: fmt(trade.entry) })}
          </Typography.Paragraph>
          <Descriptions column={{ xs: 1, sm: 2, lg: 3 }} size="small" bordered>
            {rows.map((r) => (
              <Descriptions.Item key={r.label} label={<span style={{ color: r.color }}>{r.label}</span>}>
                {fmt(r.price)}
              </Descriptions.Item>
            ))}
          </Descriptions>
        </Card>
      )}
      <Alert type="info" showIcon title={t('ind.tr.hint')} />
    </Space>
  );
}
