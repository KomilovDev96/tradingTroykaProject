import { useState } from 'react';
import { Card, Col, Empty, Row, Statistic, Tag, Typography } from 'antd';
import { useMarketStore } from '../../entities/market/model/store';
import type { StrategyId } from '../../entities/strategy/model/types';
import { useTradesQuery } from '../../entities/trade/api/queries';
import { useT, type TranslationKey } from '../../shared/i18n';
import { formatDateTime } from '../../shared/lib/time';
import { fmt } from './format';
import { ItemList } from '../../shared/ui/ItemList';
import { toPoints } from '../../shared/lib/instrument';

export interface Stat {
  label: string;
  value: string;
  color?: string;
  hint?: string;
}

/** A row of big numbers: max, min, range… */
export function StatRow({ stats }: { stats: Stat[] }) {
  return (
    <Row gutter={[12, 12]}>
      {stats.map((s) => (
        <Col key={s.label} xs={12} md={Math.max(4, Math.floor(24 / stats.length))}>
          <Card size="small" styles={{ body: { padding: 14 } }}>
            <Statistic title={s.label} value={s.value} styles={{ content: { color: s.color, fontSize: 20 } }} />
            {s.hint && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{s.hint}</Typography.Text>}
          </Card>
        </Col>
      ))}
    </Row>
  );
}

export interface PlanRow {
  label: string;
  price: number | null;
  color: string;
  /** Reached / already passed. */
  done?: boolean;
  /** Text of the «reached» tag when it should differ (a touch in history that was not a trade). */
  doneLabel?: string;
}

/** Entry, stop-loss and take-profits as one readable ladder with the distance from the entry. */
export function PlanLadder({ entry, rows }: { entry: number | null; rows: PlanRow[] }) {
  const t = useT();
  const visible = rows.filter((r) => r.price !== null);
  return (
    <ItemList
      size="small"
      items={visible}
      rowKey={(r) => r.label}
      renderItem={(r) => {
        const diff = entry !== null && r.price !== null ? r.price - entry : null;
        return (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <span style={{ width: 10, height: 10, borderRadius: 5, background: r.color, flexShrink: 0 }} />
              <Typography.Text strong>{r.label}</Typography.Text>
              {r.done && <Tag color="success" style={{ margin: 0 }}>{r.doneLabel ?? t('strat.reached')}</Tag>}
            </span>
            <span style={{ textAlign: 'right', whiteSpace: 'nowrap', flexShrink: 0 }}>
              <Typography.Text strong style={{ color: r.color, fontVariantNumeric: 'tabular-nums' }}>
                {fmt(r.price)}
              </Typography.Text>
              {diff !== null && diff !== 0 && (
                <Typography.Text type="secondary" style={{ marginInlineStart: 8, fontSize: 12 }}>
                  {diff > 0 ? '+' : ''}
                  {t('strat.a.points', { n: toPoints(diff).toFixed(1) })}
                </Typography.Text>
              )}
            </span>
          </div>
        );
      }}
    />
  );
}

/** The three short rules: when does this strategy enter. */
export function WhenCard({ keys }: { keys: TranslationKey[] }) {
  const t = useT();
  return (
    <Card title={t('strat.e.when')} size="small">
      <ol style={{ margin: 0, paddingInlineStart: 20, display: 'grid', gap: 6 }}>
        {keys.map((k) => (
          <li key={k}>{t(k)}</li>
        ))}
      </ol>
    </Card>
  );
}

/** The last few finished trades of one strategy. */
export function RecentTrades({ strategy }: { strategy: StrategyId }) {
  const t = useT();
  const timezone = useMarketStore((s) => s.timezone);
  const [from] = useState(() => Date.now() - 7 * 24 * 3600 * 1000);
  const { data } = useTradesQuery({ strategy, from });
  const closed = (data ?? []).filter((x) => x.status !== 'OPEN').slice(0, 5);
  return (
    <Card title={t('strat.e.recent')} size="small">
      {closed.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('strat.e.noRecent')} />
      ) : (
        <ItemList
          size="small"
          items={closed}
          rowKey={(x) => x.id}
          renderItem={(x) => (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span>
                <Tag color={x.direction === 'BUY' ? 'success' : 'error'}>{x.direction}</Tag>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {formatDateTime(x.exitTime ?? x.createdAt, timezone)}
                </Typography.Text>
              </span>
              <Typography.Text strong style={{ color: (x.pnlPoints ?? 0) >= 0 ? 'var(--pos)' : 'var(--neg)' }}>
                {(x.pnlPoints ?? 0) >= 0 ? '+' : ''}
                {fmt(x.pnlPoints)}
              </Typography.Text>
            </div>
          )}
        />
      )}
    </Card>
  );
}
