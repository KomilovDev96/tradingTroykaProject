import { Card, Col, Row, Statistic, Typography } from 'antd';
import type { SummaryStats } from '../../entities/trade/model/types';
import { useT } from '../../shared/i18n';

/** A zero is shown in the neutral text colour; colours only mean something once there is a result. */
const tone = (value: number, color: string) => (value === 0 ? undefined : color);

/** Sections 32/33 — full Daily/Weekly Statistics breakdown. */
export function SummaryStatCards({ title, stats, loading }: { title: string; stats: SummaryStats | undefined; loading?: boolean }) {
  const t = useT();
  return (
    <Card title={title} loading={loading}>
      <Row gutter={[16, 16]}>
        <Col xs={12} md={6}>
          <Statistic title={t('stats.trades')} value={stats?.trades ?? 0} />
        </Col>
        <Col xs={12} md={6}>
          <Statistic title={t('stats.profit')} value={stats?.profit ?? 0} styles={{ content: { color: tone(stats?.profit ?? 0, 'var(--pos)') } }} />
        </Col>
        <Col xs={12} md={6}>
          <Statistic title="Stop Loss" value={stats?.stopLoss ?? 0} styles={{ content: { color: tone(stats?.stopLoss ?? 0, 'var(--neg)') } }} />
        </Col>
        <Col xs={12} md={6}>
          <Statistic title={t('stats.manualClose')} value={stats?.manualClose ?? 0} />
        </Col>
        <Col xs={12} md={6}>
          <Statistic title={t('stats.winRate')} value={stats?.winRate ?? 0} precision={1} suffix="%" />
        </Col>
        <Col xs={12} md={6}>
          <Statistic title={t('stats.profitPoints')} value={stats?.profitPoints ?? 0} precision={2} styles={{ content: { color: tone(stats?.profitPoints ?? 0, 'var(--pos)') } }} />
        </Col>
        <Col xs={12} md={6}>
          <Statistic title={t('stats.lossPoints')} value={stats?.lossPoints ?? 0} precision={2} styles={{ content: { color: tone(stats?.lossPoints ?? 0, 'var(--neg)') } }} />
        </Col>
        <Col xs={12} md={6}>
          <Statistic
            title={t('stats.net')}
            value={stats?.net ?? 0}
            precision={2}
            suffix={` ${t('stats.points')}`}
            styles={{ content: { color: tone(stats?.net ?? 0, (stats?.net ?? 0) > 0 ? 'var(--pos)' : 'var(--neg)') } }}
          />
        </Col>
      </Row>
      {!loading && (stats?.trades ?? 0) === 0 && (
        <Typography.Text type="secondary" style={{ display: 'block', marginTop: 12, fontSize: 12 }}>
          {t('stats.emptyHint')}
        </Typography.Text>
      )}
    </Card>
  );
}
