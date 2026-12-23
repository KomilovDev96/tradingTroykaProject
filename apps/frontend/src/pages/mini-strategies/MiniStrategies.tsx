import { Avatar, Tag, Typography } from 'antd';
import { RightOutlined } from '@ant-design/icons';
import { Link } from 'react-router-dom';
import { useAuthorBook } from '../../entities/author/api/authors';
import { CATALOG } from '../../entities/strategy/model/catalog';
import { strategyColor } from '../../entities/strategy/model/types';
import { usePublicResults } from '../../entities/results/api/results';
import { useMarketStore } from '../../entities/market/model/store';
import { GOLD } from '../../shared/lib/instrument';
import { StrategyScore } from '../../widgets/strategy-results/StrategyScore';
import { StrategySteps } from '../../widgets/strategy-results/StrategySteps';
import { useMeQuery } from '../../entities/session/api/session';
import { useT } from '../../shared/i18n';
import { telegramTap } from '../../shared/telegram/miniApp';
import { StrategyState } from '../../widgets/strategy-activation/StrategyActivation';
import { PairSwitch } from '../../widgets/pair-switch/PairSwitch';

/**
 * The Mini App's strategy list, simplified: one flat list (no authors tree, search or view modes), each strategy a card with
 * what it is, whether it is on for the chosen pair, and one button to open it.
 */
export function MiniStrategies() {
  const t = useT();
  const isAdmin = useMeQuery().data?.role === 'SUPERADMIN';
  const { authorOf } = useAuthorBook();
  const list = CATALOG.filter((s) => !s.adminOnly || isAdmin);
  // The scoreboard is counted on gold only, so it is not shown while another pair is picked.
  const gold = useMarketStore((s) => s.symbol) === GOLD;
  const { data: results } = usePublicResults();

  return (
    <div className="ms">
      <h1 className="ms-title">{t('strat.title')}</h1>
      <Typography.Text type="secondary">{t('mini.strat.sub')}</Typography.Text>
      <StrategySteps />
      <div className="ms-pair">
        <PairSwitch />
        <Typography.Text type="secondary" className="ms-pair__hint">{t('mini.strat.pairHint')}</Typography.Text>
      </div>

      <ul className="ms-list">
        {list.map((s) => {
          const author = authorOf(s.id);
          return (
            <li key={s.id} className="ms-card">
              <Link to={`/strategies/${s.id}`} className="ms-card__main" onClick={telegramTap}>
                <span className="ms-card__top">
                  <Tag color={strategyColor(s.id)} style={{ margin: 0 }}>{t(s.tagKey)}</Tag>
                  <RightOutlined className="ms-card__go" />
                </span>
                <b className="ms-card__name">{t(s.nameKey)}</b>
                <span className="ms-card__desc">{t(s.descKey)}</span>
                {gold && !s.adminOnly && <StrategyScore strategy={s.id} />}
                {author && (
                  <span className="ms-card__author">
                    <Avatar size={18} src={author.avatar ?? undefined} style={{ background: author.color, fontSize: 9 }}>{author.name.trim().slice(0, 2).toUpperCase()}</Avatar>
                    {author.name}
                  </span>
                )}
              </Link>
              <div className="ms-card__foot">
                <StrategyState strategy={s.id} />
              </div>
            </li>
          );
        })}
      </ul>
      {gold && results && <p className="page-note">{t('res.note', { symbol: results.symbol })}</p>}
    </div>
  );
}
