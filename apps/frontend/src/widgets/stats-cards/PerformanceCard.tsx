import { Card, Col, Row, Statistic } from 'antd';
import type { SummaryStats } from '../../entities/trade/model/types';
import { useT } from '../../shared/i18n';

/** Section 35 — compact dashboard cards: Today's Performance / Weekly Performance. */
export function PerformanceCard({ title, stats, loading }: { title: string; stats: SummaryStats | undefined; loading?: boolean }) {
  const t = useT();
  return (
    <Card title={title} loading={loading}>
      <Row gutter={[16, 16]}>
        <Col xs={12} md={6}>
          <Statistic title={t('stats.trades')} value={stats?.trades ?? 0} />
        </Col>
        <Col xs={12} md={6}>
          <Statistic title={t('stats.profitable')} value={stats?.profit ?? 0} styles={{ content: { color: 'var(--pos)' } }} />
        </Col>
        <Col xs={12} md={6}>
          <Statistic title={t('stats.losing')} value={stats?.stopLoss ?? 0} styles={{ content: { color: 'var(--neg)' } }} />
        </Col>
        <Col xs={12} md={6}>
          <Statistic
            title={t('stats.net')}
            value={stats?.net ?? 0}
            precision={2}
            suffix={` ${t('stats.pt')}`}
            styles={{ content: { color: (stats?.net ?? 0) >= 0 ? 'var(--pos)' : 'var(--neg)' } }}
          />
        </Col>
      </Row>
    </Card>
  );
}
