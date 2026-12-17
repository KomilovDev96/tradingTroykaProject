import { Alert, Card, Descriptions, Progress, Space, Tag, Typography } from 'antd';
import { useMarketStore } from '../../entities/market/model/store';
import { MONTH_MID } from '../../entities/strategy/model/types';
import { useOpenTradesQuery } from '../../entities/trade/api/queries';
import { ClosePositionButton } from '../../features/close-position/ui/ClosePositionButton';
import { useT, type TranslationKey } from '../../shared/i18n';
import { priceText } from '../../shared/lib/instrument';
import { formatDateTime } from '../../shared/lib/time';
import { MonthMidChart, monthMidInclude, monthMidMarkup } from '../../widgets/month-mid-chart/MonthMidChart';
import { PositionPicker } from '../../widgets/position-picker/PositionPicker';
import { usePickedPosition } from '../../widgets/position-picker/usePickedPosition';
import { StrategyChart } from '../../widgets/strategy-chart/StrategyChart';
import type { ChartLevel } from '../../widgets/trading-chart/TradingChart';
import { DeskResults } from './desk';
import { fmt } from './format';
import { PlanLadder, RecentTrades, StatRow, WhenCard } from './parts';
import { Waiting } from './tabs';

const GREEN = '#3ddc97';
const RED = '#ff5d6c';
const BLUE = '#5b9bff';
const GOLD = '#e0a62b';

const ZONE_COLOR = { UPPER: GREEN, HALF: GOLD, QUARTER: GOLD, LOWER: RED } as const;

/** Analysis: the four prices of the month, how they were counted (the formula with the real numbers), and why there is no entry. */
export function MmAnalysisTab() {
  const t = useT();
  const o = useMarketStore((s) => s.mmOutput);
  const candles = useMarketStore((s) => s.mmCandles);
  if (!o) return <Waiting />;
  const lv = o.levels;
  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StrategyChart native="H1" liveCandles={candles} levels={[]} title={t('mm.chartTitle')} drawing={<MonthMidChart candles={candles} levels={lv} chartLevels={[]} />} drawingFor={(c) => monthMidMarkup(c, lv)} includeFor={() => monthMidInclude(lv)} />
      <StatRow
        stats={[
          { label: t('strat.a.price'), value: fmt(o.currentPrice) },
          { label: t('mm.zone.UPPER'), value: fmt(lv?.upper), color: GREEN },
          { label: t('mm.zone.HALF'), value: fmt(lv?.half), color: GOLD },
          { label: t('mm.zone.QUARTER'), value: fmt(lv?.quarter), color: GOLD },
          { label: t('mm.zone.LOWER'), value: fmt(lv?.lower), color: RED },
        ]}
      />
      {!lv && <Alert type="warning" showIcon title={new Date().getUTCDate() <= 15 ? t('mm.waiting') : t('mm.noData')} />}
      {lv && (
        <>
          <Card size="small" title={t('mm.formulaTitle')}>
            <ol style={{ margin: 0, paddingInlineStart: 20, display: 'grid', gap: 8 }}>
              <li>{t('mm.f.half', { max1: fmt(lv.max1), min1: fmt(lv.min1), half: fmt(lv.half) })}</li>
              <li>{t('mm.f.quarter', { max1: fmt(lv.max1), max2: fmt(lv.max2), min1: fmt(lv.min1), min2: fmt(lv.min2), quarter: fmt(lv.quarter) })}</li>
              <li>{t('mm.f.range', { max1: fmt(lv.max1), min1: fmt(lv.min1), range: fmt(lv.range) })}</li>
              <li>{t('mm.f.upper', { price: fmt(lv.price), range: fmt(lv.range), upper: fmt(lv.upper) })}</li>
              <li>{t('mm.f.lower', { price: fmt(lv.price), range: fmt(lv.range), lower: fmt(lv.lower) })}</li>
            </ol>
          </Card>
          <Card size="small" title={t('mm.levelsTitle')}>
            <Descriptions column={{ xs: 1, sm: 2 }} size="small" bordered>
              <Descriptions.Item label={t('mm.l.period')}>{new Date(lv.monthStart).toISOString().slice(0, 10)} – {new Date(lv.analysisEnd - 1).toISOString().slice(0, 10)}</Descriptions.Item>
              <Descriptions.Item label={t('mm.l.price')}>{fmt(lv.price)}</Descriptions.Item>
              <Descriptions.Item label={t('mm.l.max1')}>{fmt(lv.max1)}</Descriptions.Item>
              <Descriptions.Item label={t('mm.l.min1')}>{fmt(lv.min1)}</Descriptions.Item>
              <Descriptions.Item label={t('mm.l.max2')}>{fmt(lv.max2)}</Descriptions.Item>
              <Descriptions.Item label={t('mm.l.min2')}>{fmt(lv.min2)}</Descriptions.Item>
              {o.zones.map((z) => (
                <Descriptions.Item key={z.key} label={<span style={{ color: ZONE_COLOR[z.key] }}>{t(`mm.zone.${z.key}` as TranslationKey)}</span>}>
                  {fmt(z.price)} <Typography.Text type="secondary">({t(`mm.zoneHint.${z.key}` as TranslationKey)})</Typography.Text>
                </Descriptions.Item>
              ))}
            </Descriptions>
          </Card>
        </>
      )}
      <Alert type="info" showIcon title={t('mm.hint')} />
    </Space>
  );
}

/** Real time: open positions (several at once) or how close the next entry is. */
export function MmEntriesTab() {
  const t = useT();
  const o = useMarketStore((s) => s.mmOutput);
  const candles = useMarketStore((s) => s.mmCandles);
  const timezone = useMarketStore((s) => s.timezone);
  const { list: openList, picked: mine, setPickedId } = usePickedPosition(useOpenTradesQuery(MONTH_MID).data);
  if (!o) return <Waiting />;
  const lv = o.levels;
  const levels: ChartLevel[] = mine
    ? [
        { price: mine.entryPrice, color: BLUE, title: t('strat.e.entry'), lineStyle: 0 },
        { price: mine.stopLoss, color: RED, title: t('strat.e.stop'), lineStyle: 0 },
        { price: mine.takeProfit1, color: GREEN, title: 'TP', lineStyle: 0 },
      ]
    : [];
  const pnl = mine ? (mine.direction === 'BUY' ? o.currentPrice - mine.entryPrice : mine.entryPrice - o.currentPrice) : null;
  const moved = mine ? (mine.direction === 'BUY' ? mine.stopLoss > (mine.initialStopLoss ?? mine.stopLoss) : mine.stopLoss < (mine.initialStopLoss ?? mine.stopLoss)) : false;
  const { watch } = o;
  const steps = [
    { label: t('mm.p.levels'), done: !!lv },
    { label: watch.count > 0 && watch.direction ? t('mm.run', { count: String(watch.count), dir: t(watch.direction === 'UP' ? 'mm.dir.UP' : 'mm.dir.DOWN') }) : t('mm.p.run'), done: watch.count >= 3 },
    { label: watch.zone ? t('mm.atZone', { zone: t(`mm.zone.${watch.zone}` as TranslationKey) }) : t('mm.p.zone'), done: !!watch.zone },
  ];
  const count = steps.filter((s) => s.done).length;
  const next = steps.findIndex((s) => !s.done);

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <StrategyChart native="H1" strategy={MONTH_MID} liveCandles={candles} levels={levels} title={t('mm.chartTitle')} drawing={<MonthMidChart candles={candles} levels={lv} chartLevels={levels} />} drawingFor={(c) => monthMidMarkup(c, lv)} includeFor={() => monthMidInclude(lv)} />

      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 16, fontWeight: 600 }}>{t('signal.title')}</span>
          <Space>
            {o.openPositions > 0 && <Tag>{t('mm.positions', { count: String(o.openPositions) })}</Tag>}
            <Tag color={mine ? (mine.direction === 'BUY' ? 'success' : 'error') : 'default'} style={{ fontSize: 16, padding: '2px 12px', margin: 0 }}>
              {mine ? mine.direction : t('phase.WAITING')}
            </Tag>
          </Space>
        </div>
        <PositionPicker list={openList} picked={mine} onPick={setPickedId} />
        {mine ? (
          <Space orientation="vertical" size="middle" style={{ width: '100%', marginTop: 12 }}>
            <Alert type="info" showIcon title={t('fibo.q.entryAt', { price: priceText(mine.entryPrice), time: formatDateTime(mine.confirmationTime, timezone) })} />
            <PlanLadder
              entry={mine.entryPrice}
              rows={[
                { label: t('strat.e.entry'), price: mine.entryPrice, color: BLUE },
                { label: t('strat.e.stop'), price: mine.stopLoss, color: RED },
                { label: 'TP', price: mine.takeProfit1, color: GREEN },
              ]}
            />
            {mine.takeProfit1 === null && <Typography.Text type="secondary">{t('mm.target.none')}</Typography.Text>}
            {moved && <Typography.Text type="secondary">{t('mm.stopMoved')}</Typography.Text>}
            {pnl !== null && (
              <Typography.Text strong style={{ color: pnl >= 0 ? 'var(--pos)' : 'var(--neg)', fontSize: 18 }}>
                {pnl >= 0 ? '+' : ''}
                {priceText(pnl)}
              </Typography.Text>
            )}
            <ClosePositionButton strategy={MONTH_MID} signalId={mine.signalId} />
          </Space>
        ) : (
          <>
            {o.newsBlocked && <Alert type="warning" showIcon title={t('zs.news')} style={{ margin: '12px 0' }} />}
            {!lv && <Alert type="warning" showIcon title={t('mm.waiting')} style={{ margin: '12px 0' }} />}
            <div style={{ marginTop: 12 }}>{t('mm.p.title')}</div>
            <Progress percent={(count / steps.length) * 100} status="active" format={() => `${count} / ${steps.length}`} />
            <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'grid', gap: 4 }}>
              {steps.map((s, i) => (
                <li key={i}>
                  <Typography.Text type={s.done ? 'success' : i === next ? undefined : 'secondary'} strong={i === next}>
                    {s.done ? '✓' : i === next ? '➜' : '○'} {s.label}
                  </Typography.Text>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <div className="side-grid">
        <WhenCard keys={['strat.e.mm.when1', 'strat.e.mm.when2', 'strat.e.mm.when3']} />
        <RecentTrades strategy={MONTH_MID} />
      </div>
      <DeskResults strategy={MONTH_MID} />
    </Space>
  );
}
