import { useState } from 'react';
import { Avatar, Button, Empty, Input, Segmented, Tag, Typography } from 'antd';
import { AppstoreOutlined, RightOutlined, UnorderedListOutlined, UserOutlined } from '@ant-design/icons';
import { Link } from 'react-router-dom';
import { usePublicResults } from '../../entities/results/api/results';
import { useMeQuery } from '../../entities/session/api/session';
import { useT } from '../../shared/i18n';
import { StrategyCard } from '../../widgets/strategy-card/StrategyCard';
import { SocialLinks } from '../../widgets/author-socials/SocialLinks';
import { useAuthorGroups } from './useAuthorGroups';

const initials = (name: string) => name.trim().slice(0, 2).toUpperCase();

/** An author may have up to ten strategies: only the first row is shown until «Show all» is pressed. */
const PREVIEW = 4;

type ViewMode = 'list' | 'cards';
const VIEW_KEY = 'strategies.view';
const readView = (): ViewMode => {
  try {
    return localStorage.getItem(VIEW_KEY) === 'cards' ? 'cards' : 'list';
  } catch {
    return 'list';
  }
};

/** The showcase: authors (rows with their strategies, or a card grid), with search and an author filter. Strategies live inside an author. */
export function StrategiesPage() {
  const t = useT();
  const isAdmin = useMeQuery().data?.role === 'SUPERADMIN';
  const allGroups = useAuthorGroups();
  const { data: results } = usePublicResults();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<string>('all');
  const [view, setView] = useState<ViewMode>(readView);
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const changeView = (v: ViewMode) => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* private mode: the choice just isn't remembered */
    }
  };

  const q = query.trim().toLowerCase();
  const searching = q !== '' || filter !== 'all';
  const groups = allGroups
    .filter((g) => filter === 'all' || g.author.id === filter)
    .map((g) => ({
      ...g,
      list: g.list.filter((s) => q === '' || `${t(s.nameKey)} ${t(s.tagKey)} ${g.author.name}`.toLowerCase().includes(q)),
    }))
    .filter((g) => g.list.length > 0);

  // Open by default so the strategy cards are visible at once; a manual toggle wins.
  const isOpen = (id: string) => (id in toggled ? toggled[id] : true);
  const toggle = (id: string) => setToggled((m) => ({ ...m, [id]: !isOpen(id) }));

  return (
    <div className="page strat-page">
      <div className="page-hero">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span className="kicker">{t('strat.heroKicker')}</span>
          <span className="live-pill">
            <span className="pulse-dot" />
            {t('strat.heroLive')}
          </span>
        </div>
        <Typography.Title level={1} style={{ margin: 0 }}>
          {t('strat.title')}
        </Typography.Title>
        <Typography.Text type="secondary" style={{ display: 'block', maxWidth: 720 }}>
          {t('strat.subtitle')}
        </Typography.Text>
      </div>

      <ol className="page-steps">
        {(['strat.step1', 'strat.step2', 'strat.step3'] as const).map((key, i) => (
          <li key={key}>
            <b>{i + 1}</b>
            <span>{t(key)}</span>
          </li>
        ))}
      </ol>

      <div className="strat-toolbar">
        <Input.Search
          allowClear
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('strat.search')}
          aria-label={t('strat.search')}
          className="strat-search"
        />
        <Segmented<ViewMode>
          value={view}
          onChange={changeView}
          aria-label={t('strat.view')}
          options={[
            { value: 'list', icon: <UnorderedListOutlined />, label: t('strat.viewList') },
            { value: 'cards', icon: <AppstoreOutlined />, label: t('strat.viewCards') },
          ]}
        />
        <div className="chip-row" role="group">
          <button type="button" className={`chip${filter === 'all' ? ' chip--on' : ''}`} onClick={() => setFilter('all')}>
            {t('strat.filterAll')}
          </button>
          {allGroups.map(({ author }) => (
            <button
              key={author.id}
              type="button"
              className={`chip${filter === author.id ? ' chip--on' : ''}`}
              onClick={() => setFilter(filter === author.id ? 'all' : author.id)}
            >
              <Avatar size={20} src={author.avatar ?? undefined} style={{ background: author.color, fontSize: 10, flexShrink: 0 }}>
                {initials(author.name)}
              </Avatar>
              {author.name}
            </button>
          ))}
        </div>
      </div>

      {groups.length === 0 && (
        <Empty
          className="strat-empty"
          description={
            <>
              <Typography.Title level={5} style={{ margin: '0 0 4px' }}>
                {t('strat.emptyTitle')}
              </Typography.Title>
              <Typography.Text type="secondary">{t('strat.emptyText')}</Typography.Text>
            </>
          }
        >
          <Button
            onClick={() => {
              setQuery('');
              setFilter('all');
            }}
          >
            {t('strat.resetFilters')}
          </Button>
        </Empty>
      )}

      {view === 'cards' ? (
        <div className="author-cards">
          {groups.map(({ author }) => {
            const total = allGroups.find((g) => g.author.id === author.id)?.list.length ?? 0;
            return (
              <article key={author.id} className="author-card">
                <Avatar size={72} src={author.avatar ?? undefined} style={{ background: author.color, fontWeight: 700, fontSize: 24 }}>
                  {initials(author.name)}
                </Avatar>
                <h3 className="author-card__name display-font">
                  {author.id ? (
                    <Link to={`/authors/${author.id}`} className="author-card__link" aria-label={`${t('author.open')}: ${author.name}`}>
                      {author.name}
                    </Link>
                  ) : (
                    author.name
                  )}
                </h3>
                <p className="author-card__bio clamp-2">{author.bio}</p>
                <Tag style={{ margin: 0 }}>{t('strat.count', { n: total })}</Tag>
                <div className="author-card__foot">
                  <SocialLinks socials={author.socials} size="sm" />
                  {author.id && (
                    <span className="author-card__open" aria-hidden>
                      {t('strat.open')} <RightOutlined />
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        groups.map(({ author, list }, gi) => {
          const open = isOpen(author.id);
          const total = allGroups.find((g) => g.author.id === author.id)?.list.length ?? list.length;
          return (
            <section key={author.id} className={`author-section${open ? ' author-section--open' : ''}`} style={{ '--author': author.color } as React.CSSProperties}>
              <div className="author-headrow">
                <button
                  type="button"
                  className="author-head"
                  aria-expanded={open}
                  aria-label={`${author.name}: ${t('strat.toggleAuthor')}`}
                  onClick={() => toggle(author.id)}
                >
                  <Avatar size={72} src={author.avatar ?? undefined} className="author-head__avatar" style={{ background: author.color, fontWeight: 700, fontSize: 24, flexShrink: 0 }}>
                    {initials(author.name)}
                  </Avatar>
                  <span className="author-head__text">
                    <span className="author-head__kicker">{t('strat.by')}</span>
                    <span className="author-head__name display-font">{author.name}</span>
                    <span className="author-head__bio">{author.bio}</span>
                  </span>
                  <Tag style={{ margin: 0, flexShrink: 0 }}>{t('strat.count', { n: total })}</Tag>
                  <span className="author-head__chevron" aria-hidden>
                    ›
                  </span>
                </button>
                <SocialLinks socials={author.socials} size="sm" />
                {author.id && (
                  <Link to={`/authors/${author.id}`} className="author-profile-link" aria-label={`${t('author.openProfile')}: ${author.name}`}>
                    <UserOutlined aria-hidden />
                    <span className="author-profile-link__text">{t('author.openProfile')}</span>
                  </Link>
                )}
              </div>
              <div className="author-body">
                <div className="author-body__inner">
                  <div className="strat-grid">
                    {(searching || expanded[author.id] ? list : list.slice(0, PREVIEW)).map((s, si) => (
                      <StrategyCard key={s.id} strategy={s} locked={s.adminOnly && !isAdmin} primary={gi === 0 && si === 0 && !searching} />
                    ))}
                  </div>
                  {!searching && list.length > PREVIEW && (
                    <div className="strat-more">
                      <Button aria-expanded={Boolean(expanded[author.id])} onClick={() => setExpanded((m) => ({ ...m, [author.id]: !m[author.id] }))}>
                        {expanded[author.id] ? t('strat.showLess') : t('strat.showAll', { n: list.length })}
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            </section>
          );
        })
      )}

      {results && <p className="page-note">{t('res.note', { symbol: results.symbol })}</p>}
    </div>
  );
}
