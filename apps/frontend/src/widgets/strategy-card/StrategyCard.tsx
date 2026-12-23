import { GOLD } from '../../shared/lib/instrument';
import { Button, Card, Tag, Typography } from 'antd';
import { Link } from 'react-router-dom';
import type { CatalogStrategy } from '../../entities/strategy/model/catalog';
import { strategyColor } from '../../entities/strategy/model/types';
import { useT } from '../../shared/i18n';
import { HowItWorksCompact } from '../../pages/strategies/HowItWorks';
import { StrategyScore } from '../strategy-results/StrategyScore';
import { StrategyState } from '../strategy-activation/StrategyActivation';

/** One strategy: tags, name, description, «How it works», the on/off state and the link to its tabs. */
export function StrategyCard({ strategy: s, locked, primary }: { strategy: CatalogStrategy; locked: boolean; primary?: boolean }) {
  const t = useT();
  return (
    <Card
      hoverable={!locked}
      className={primary ? 'card-primary' : undefined}
      style={{ height: '100%', opacity: locked ? 0.6 : 1 }}
      styles={{ body: { display: 'flex', flexDirection: 'column', gap: 10, height: '100%' } }}
    >
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <Tag color={strategyColor(s.id)} style={{ margin: 0 }}>
          {t(s.tagKey)}
        </Tag>
        {s.adminOnly && <Tag style={{ margin: 0 }}>{t('strat.adminOnly')}</Tag>}
      </div>
      <Typography.Title level={4} className="strategy-card-title" style={{ margin: 0, fontSize: 19 }}>
        {t(s.nameKey)}
      </Typography.Title>
      <Typography.Paragraph type="secondary" className="clamp-3" style={{ flex: 1, margin: 0 }}>
        {t(s.descKey)}
      </Typography.Paragraph>
      {!s.adminOnly && <StrategyScore strategy={s.id} />}
      <HowItWorksCompact strategy={s.id} link={!locked} />
      <StrategyState strategy={s.id} symbol={GOLD} />
      <Link to={`/strategies/${s.id}`} tabIndex={locked ? -1 : undefined}>
        <Button type="primary" block disabled={locked}>
          {t('strat.open')}
        </Button>
      </Link>
    </Card>
  );
}
