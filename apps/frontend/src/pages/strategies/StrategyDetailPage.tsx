import { Alert, Avatar, Space, Tabs, Tag, Typography } from 'antd';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useMeQuery } from '../../entities/session/api/session';
import { useAuthorBook } from '../../entities/author/api/authors';
import { findStrategy } from '../../entities/strategy/model/catalog';
import { strategyColor } from '../../entities/strategy/model/types';
import { useT } from '../../shared/i18n';
import { TABS } from './registry';
import { AiPage } from '../ai/AiPage';
import { AiLongPage } from '../ai-long/AiLongPage';
import { HowItWorks } from './HowItWorks';
import { useGoldOnly } from '../../widgets/pair-switch/PairSwitch';
import { StrategySwitch } from '../../widgets/strategy-activation/StrategyActivation';

/** One strategy: who wrote it, what it is, then three tabs — Analysis (what the market shows), Entries (when to enter, stop, take) and How it works (the rules in plain words). */
export function StrategyDetailPage() {
  const t = useT();
  const { id } = useParams();
  const isAdmin = useMeQuery().data?.role === 'SUPERADMIN';
  const strategy = findStrategy(id);
  const { authorOf } = useAuthorBook();
  const [params, setParams] = useSearchParams();
  const tabParam = params.get('tab');
  const goldOnly = strategy?.id === 'AI' || strategy?.id === 'AI_LONG';
  useGoldOnly(goldOnly);
  const activeTab = tabParam === 'entries' || tabParam === 'how' || tabParam === 'panel' ? tabParam : 'analysis';

  if (!strategy) {
    return (
      <Space orientation="vertical" className="page">
        <Alert type="warning" showIcon title={t('strat.notFound')} />
        <Link to="/strategies">{t('strat.back')}</Link>
      </Space>
    );
  }

  const author = authorOf(strategy.id);
  const tabs = TABS[strategy.id];
  const locked = strategy.adminOnly && !isAdmin;
  const Analysis = tabs.analysis;
  const Entries = tabs.entries;

  return (
    <Space orientation="vertical" size="middle" className="page">
      <Link to="/strategies">← {t('strat.back')}</Link>

      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        {author && (
          <Avatar size={56} src={author.avatar ?? undefined} style={{ background: author.color, fontWeight: 700 }}>
            {author.name.trim().slice(0, 2).toUpperCase()}
          </Avatar>
        )}
        <div style={{ minWidth: 0, flex: '1 1 240px' }}>
          {author && (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {t('strat.by')}: {author.name}
            </Typography.Text>
          )}
          <Typography.Title level={3} style={{ margin: 0 }}>
            {t(strategy.nameKey)}
          </Typography.Title>
          <Typography.Text type="secondary">{t(strategy.descKey)}</Typography.Text>
        </div>
        <Space wrap>
          <Tag color={strategyColor(strategy.id)}>{t(strategy.tagKey)}</Tag>
        </Space>
      </div>

      {!locked && <StrategySwitch strategy={strategy.id} />}

      {locked ? (
        <Alert type="info" showIcon title={t('strat.locked.title')} description={t('strat.locked.text')} />
      ) : (
        <Tabs
          activeKey={activeTab}
          onChange={(key) => setParams(key === 'analysis' ? {} : { tab: key }, { replace: true })}
          size="large"
          className="strategy-tabs"
          items={[
            { key: 'analysis', label: t('strat.tab.analysis'), children: <><Typography.Paragraph type="secondary">{t('strat.tab.analysis.hint')}</Typography.Paragraph><Analysis /></> },
            { key: 'entries', label: t('strat.tab.entries'), children: <><Typography.Paragraph type="secondary">{t('strat.tab.entries.hint')}</Typography.Paragraph><Entries /></> },
            ...(strategy.id === 'AI' || strategy.id === 'AI_LONG' ? [{ key: 'panel', label: t('strat.tab.panel'), children: strategy.id === 'AI' ? <AiPage /> : <AiLongPage /> }] : []),
            { key: 'how', label: t('strat.tab.how'), children: <><Typography.Paragraph type="secondary">{t('strat.tab.how.hint')}</Typography.Paragraph><HowItWorks strategy={strategy.id} /></> },
          ]}
        />
      )}
    </Space>
  );
}
