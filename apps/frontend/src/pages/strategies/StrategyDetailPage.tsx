import { Alert, Avatar, Segmented, Space, Tabs, Tag, Typography } from 'antd';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useMeQuery } from '../../entities/session/api/session';
import { useAuthorBook } from '../../entities/author/api/authors';
import { findStrategy } from '../../entities/strategy/model/catalog';
import { FIBO_QM_VARIANT_IDS, strategyColor, type StrategyId } from '../../entities/strategy/model/types';
import { useT } from '../../shared/i18n';
import { isMiniApp } from '../../shared/telegram/miniApp';
import { TABS } from './registry';
import { AiPage } from '../ai/AiPage';
import { AiLongPage } from '../ai-long/AiLongPage';
import { HowItWorks } from './HowItWorks';
import { useGoldOnly } from '../../widgets/pair-switch/PairSwitch';
import { StrategySwitch } from '../../widgets/strategy-activation/StrategyActivation';
import { FiboQmReplay } from '../../widgets/strategy-replay/FiboQmReplay';
import { RobotDownload } from '../../widgets/strategy-robot/RobotDownload';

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
  const mini = isMiniApp();
  // In the Mini App the live view is the first thing to see; on the site the analysis comes first.
  const firstTab = mini ? 'entries' : 'analysis';
  const activeTab = tabParam === 'analysis' || tabParam === 'entries' || tabParam === 'how' || tabParam === 'panel' ? tabParam : firstTab;

  if (!strategy) {
    return (
      <Space orientation="vertical" className="page">
        <Alert type="warning" showIcon title={t('strat.notFound')} />
        <Link to="/strategies">{t('strat.back')}</Link>
      </Space>
    );
  }

  const author = authorOf(strategy.id);
  // Fibo QM runs on four candle lengths; the picker inside the page chooses which one is on screen, switched on and counted.
  const isFibo = strategy.id === 'FIBO_QM';
  const fiboOf = (tf: string | null): StrategyId => (tf === '1h' ? 'FIBO_QM_H1' : tf === '4h' ? 'FIBO_QM_H4' : tf === '5m' ? 'FIBO_QM_M5' : 'FIBO_QM');
  const fromLink = id && FIBO_QM_VARIANT_IDS.includes(id as StrategyId) && id !== 'FIBO_QM' ? (id as StrategyId) : null;
  const active: StrategyId = isFibo ? (fromLink ?? fiboOf(params.get('tf'))) : strategy.id;
  const tfKey = active === 'FIBO_QM_H1' ? '1h' : active === 'FIBO_QM_H4' ? '4h' : active === 'FIBO_QM_M5' ? '5m' : '30m';
  const withTf = (extra: Record<string, string>) => (isFibo && tfKey !== '30m' ? { tf: tfKey, ...extra } : extra);
  const pickTf = (tf: string) => setParams({ ...(tf === '30m' ? {} : { tf }), ...(tabParam ? { tab: tabParam } : {}) }, { replace: true });
  const tfPicker = isFibo && (
    <Segmented
      value={tfKey}
      onChange={(v) => pickTf(String(v))}
      options={[{ value: '30m', label: t('fibo.tf.30m') }, { value: '1h', label: t('fibo.tf.1h') }, { value: '4h', label: t('fibo.tf.4h') }, { value: '5m', label: t('fibo.tf.5m') }]}
    />
  );
  const tabs = TABS[active];
  const locked = strategy.adminOnly && !isAdmin;
  const Analysis = tabs.analysis;
  const Entries = tabs.entries;
  const hasPanel = strategy.id === 'AI' || strategy.id === 'AI_LONG';
  const bodies = {
    analysis: <><Typography.Paragraph type="secondary">{t('strat.tab.analysis.hint')}</Typography.Paragraph><Analysis /></>,
    entries: <><Typography.Paragraph type="secondary">{t('strat.tab.entries.hint')}</Typography.Paragraph><Entries /></>,
    panel: strategy.id === 'AI' ? <AiPage /> : <AiLongPage />,
    how: <><Typography.Paragraph type="secondary">{t('strat.tab.how.hint')}</Typography.Paragraph><HowItWorks strategy={active} /></>,
  };
  const pick = (key: string) => setParams(withTf(key === firstTab ? {} : { tab: key }), { replace: true });

  if (mini) {
    return (
      <div className="sd">
        <div className="sd-head">
          <Tag color={strategyColor(strategy.id)} style={{ margin: 0, alignSelf: 'flex-start' }}>{t(strategy.tagKey)}</Tag>
          <h1 className="sd-title">{t(strategy.nameKey)}</h1>
          <Typography.Text type="secondary" className="sd-desc">{t(strategy.descKey)}</Typography.Text>
        </div>
        {tfPicker}
        {!locked && <StrategySwitch strategy={active} />}
        {isAdmin && active === 'FIBO_QM' && <FiboQmReplay />}
        {!strategy.adminOnly && <RobotDownload strategy={strategy.id} />}
        {locked ? (
          <Alert type="info" showIcon title={t('strat.locked.title')} description={t('strat.locked.text')} />
        ) : (
          <>
            <Segmented
              block
              value={activeTab}
              onChange={(key) => pick(String(key))}
              options={[
                { value: 'entries', label: t('mini.tab.now') },
                { value: 'analysis', label: t('strat.tab.analysis') },
                ...(hasPanel ? [{ value: 'panel', label: t('mini.tab.panel') }] : []),
                { value: 'how', label: t('mini.tab.how') },
              ]}
            />
            <div className="sd-body">{bodies[activeTab]}</div>
          </>
        )}
      </div>
    );
  }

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

      {tfPicker}
      {!locked && <StrategySwitch strategy={active} />}
      {isAdmin && active === 'FIBO_QM' && <FiboQmReplay />}
      {!strategy.adminOnly && <RobotDownload strategy={strategy.id} />}

      {locked ? (
        <Alert type="info" showIcon title={t('strat.locked.title')} description={t('strat.locked.text')} />
      ) : (
        <Tabs
          activeKey={activeTab}
          onChange={(key) => setParams(withTf(key === 'analysis' ? {} : { tab: key }), { replace: true })}
          size="large"
          className="strategy-tabs"
          items={[
            { key: 'analysis', label: t('strat.tab.analysis'), children: <><Typography.Paragraph type="secondary">{t('strat.tab.analysis.hint')}</Typography.Paragraph><Analysis /></> },
            { key: 'entries', label: t('strat.tab.entries'), children: <><Typography.Paragraph type="secondary">{t('strat.tab.entries.hint')}</Typography.Paragraph><Entries /></> },
            ...(strategy.id === 'AI' || strategy.id === 'AI_LONG' ? [{ key: 'panel', label: t('strat.tab.panel'), children: strategy.id === 'AI' ? <AiPage /> : <AiLongPage /> }] : []),
            { key: 'how', label: t('strat.tab.how'), children: <><Typography.Paragraph type="secondary">{t('strat.tab.how.hint')}</Typography.Paragraph><HowItWorks strategy={active} /></> },
          ]}
        />
      )}
    </Space>
  );
}
