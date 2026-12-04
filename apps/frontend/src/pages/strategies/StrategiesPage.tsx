import { useMemo, useState } from 'react';
import { Avatar, Button, Card, Empty, Input, Tag, Typography } from 'antd';
import { Link } from 'react-router-dom';
import { useMeQuery } from '../../entities/session/api/session';
import { useAuthorBook, type AuthorDTO } from '../../entities/author/api/authors';
import { CATALOG } from '../../entities/strategy/model/catalog';
import { strategyColor } from '../../entities/strategy/model/types';
import { useT } from '../../shared/i18n';
import { HowItWorksCompact } from './HowItWorks';
import { StrategySwitch } from '../../widgets/strategy-activation/StrategyActivation';

/** Sections beyond this many authors start collapsed. */
const OPEN_BY_DEFAULT = 3;

const initials = (name: string) => name.trim().slice(0, 2).toUpperCase();

/** The showcase: strategies grouped by author, with search and an author filter. Each card leads to the strategy's Analysis / Entries tabs. */
export function StrategiesPage() {
  const t = useT();
  const isAdmin = useMeQuery().data?.role === 'SUPERADMIN';
  const { authors, authorOf } = useAuthorBook();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<string>('all');
  const [showAll, setShowAll] = useState(false);
  const [toggled, setToggled] = useState<Record<string, boolean>>({});

  const noAuthor: AuthorDTO = { id: '', name: t('authors.none'), bio: '', avatar: null, color: '#8c8c8c', sortOrder: 99 };
  const allGroups = useMemo(
    () =>
      [...authors, noAuthor]
        .map((author) => ({ author, list: CATALOG.filter((s) => (authorOf(s.id)?.id ?? '') === author.id) }))
        .filter((g) => g.list.length > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [authors, authorOf],
  );

  const q = query.trim().toLowerCase();
  const searching = q !== '' || filter !== 'all';
  const groups = allGroups
    .filter((g) => filter === 'all' || g.author.id === filter)
    .map((g) => ({
      ...g,
      list: g.list.filter((s) => q === '' || `${t(s.nameKey)} ${t(s.tagKey)} ${g.author.name}`.toLowerCase().includes(q)),
    }))
    .filter((g) => g.list.length > 0);

  const many = allGroups.length > OPEN_BY_DEFAULT;
  const isOpen = (id: string, index: number) => {
    if (id in toggled) return toggled[id];
    return searching || !many || showAll || index < OPEN_BY_DEFAULT;
  };
  const toggle = (id: string, index: number) => setToggled((m) => ({ ...m, [id]: !isOpen(id, index) }));
  const toggleShowAll = () => {
    setToggled({});
    setShowAll((v) => !v);
  };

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

      <div className="strat-toolbar">
        <Input.Search
          allowClear
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('strat.search')}
          aria-label={t('strat.search')}
          className="strat-search"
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

      {groups.map(({ author, list }, gi) => {
        const open = isOpen(author.id, gi);
        return (
          <section key={author.id} className={`author-section${open ? ' author-section--open' : ''}`}>
            <button
              type="button"
              className="author-head"
              aria-expanded={open}
              aria-label={`${author.name}: ${t('strat.toggleAuthor')}`}
              onClick={() => toggle(author.id, gi)}
            >
              <Avatar size={40} src={author.avatar ?? undefined} style={{ background: author.color, fontWeight: 700, flexShrink: 0 }}>
                {initials(author.name)}
              </Avatar>
              <span className="author-head__text">
                <span className="author-head__name display-font">{author.name}</span>
                <span className="author-head__bio">{author.bio}</span>
              </span>
              <Tag style={{ margin: 0, flexShrink: 0 }}>{t('strat.count', { n: list.length })}</Tag>
              <span className="author-head__chevron" aria-hidden>
                ›
              </span>
            </button>
            <div className="author-body">
              <div className="author-body__inner">
                <div className="strat-grid">
                  {list.map((s, si) => {
                    const locked = s.adminOnly && !isAdmin;
                    return (
                      <Card
                        key={s.id}
                        hoverable={!locked}
                        className={gi === 0 && si === 0 && !locked && !searching ? 'card-primary' : undefined}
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
                        <HowItWorksCompact strategy={s.id} link={!locked} />
                        <StrategySwitch strategy={s.id} disabled={locked} />
                        <Link to={`/strategies/${s.id}`} tabIndex={locked ? -1 : undefined}>
                          <Button type="primary" block disabled={locked}>
                            {t('strat.open')}
                          </Button>
                        </Link>
                      </Card>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>
        );
      })}

      {many && !searching && groups.length > 0 && (
        <Button className="strat-showall" onClick={toggleShowAll}>
          {showAll ? t('strat.hideAuthors') : `${t('strat.showAllAuthors')} (${allGroups.length})`}
        </Button>
      )}
    </div>
  );
}
