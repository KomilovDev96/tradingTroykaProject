import { useMemo, useState } from 'react';
import { Avatar, Button, Result, Skeleton, Statistic, Typography } from 'antd';
import { ArrowLeftOutlined, EditOutlined } from '@ant-design/icons';
import { Link, useParams } from 'react-router-dom';
import { useAuthorBook, useAuthorsQuery } from '../../entities/author/api/authors';
import { useMeQuery } from '../../entities/session/api/session';
import { CATALOG } from '../../entities/strategy/model/catalog';
import { useSummaryStatsQuery } from '../../entities/trade/api/queries';
import { useT } from '../../shared/i18n';
import { AuthorForm, authorInitials } from '../../widgets/author-form/AuthorForm';
import { SocialLinks } from '../../widgets/author-socials/SocialLinks';
import { StrategyCard } from '../../widgets/strategy-card/StrategyCard';

/** Author profile: who they are, how to reach them, and their strategies (same cards as the showcase). */
export function AuthorPage() {
  const t = useT();
  const { id = '' } = useParams();
  const isSuper = useMeQuery().data?.role === 'SUPERADMIN';
  const { isLoading } = useAuthorsQuery();
  const { authors, authorOf } = useAuthorBook();
  const [editing, setEditing] = useState(false);
  const author = authors.find((a) => a.id === id);
  const strategies = CATALOG.filter((s) => authorOf(s.id)?.id === id);
  // Real numbers only: the viewer's own closed trades on this author's strategies (AI ones count for the super admin only).
  const visibleIds = strategies.filter((s) => !s.adminOnly || isSuper).map((s) => s.id);
  const range = useMemo(() => ({ from: 0, to: Date.now() - (Date.now() % 60_000) }), []);
  const stats = useSummaryStatsQuery(range.from, range.to, visibleIds.length > 0 ? visibleIds : undefined);
  const hasStats = visibleIds.length > 0 && !!stats.data && stats.data.trades > 0;

  if (!author) {
    return (
      <div className="page">
        {isLoading ? (
          <Skeleton active avatar paragraph={{ rows: 3 }} />
        ) : (
          <Result
            status="404"
            title={t('author.notFoundTitle')}
            subTitle={t('author.notFoundText')}
            extra={
              <Link to="/strategies">
                <Button type="primary">{t('author.back')}</Button>
              </Link>
            }
          />
        )}
      </div>
    );
  }

  return (
    <div className="page author-page">
      <Link to="/strategies" className="author-back">
        <ArrowLeftOutlined aria-hidden /> {t('author.back')}
      </Link>

      <header className="author-hero">
        <Avatar size={96} src={author.avatar ?? undefined} style={{ background: author.color, fontWeight: 700, fontSize: 32, flexShrink: 0 }}>
          {authorInitials(author.name)}
        </Avatar>
        <div className="author-hero__main">
          <Typography.Title level={1} style={{ margin: 0 }} className="author-hero__name">
            {author.name}
          </Typography.Title>
          {author.bio && (
            <Typography.Paragraph type="secondary" style={{ margin: 0, maxWidth: 680 }}>
              {author.bio}
            </Typography.Paragraph>
          )}
          <SocialLinks socials={author.socials} />
        </div>
        {isSuper && (
          <Button icon={<EditOutlined />} onClick={() => setEditing(true)} className="author-hero__edit">
            {t('author.edit')}
          </Button>
        )}
      </header>

      {author.about && (
        <section className="author-about">
          <Typography.Title level={4} style={{ marginTop: 0 }}>
            {t('author.about')}
          </Typography.Title>
          <Typography.Paragraph style={{ margin: 0, whiteSpace: 'pre-line' }}>{author.about}</Typography.Paragraph>
        </section>
      )}

      {hasStats && stats.data && (
        <section className="author-stats" aria-label={t('author.statsTitle')}>
          <Typography.Text type="secondary" style={{ gridColumn: '1 / -1' }}>
            {t('author.statsTitle')}
          </Typography.Text>
          <Statistic title={t('author.statsStrategies')} value={strategies.length} />
          <Statistic title={t('author.statsTrades')} value={stats.data.trades} />
          <Statistic title={t('stats.winRate')} value={stats.data.winRate} precision={1} suffix="%" />
        </section>
      )}

      <Typography.Title level={3} style={{ margin: 0 }}>
        {t('author.strategies')}
      </Typography.Title>
      {strategies.length === 0 ? (
        <Typography.Text type="secondary">{t('author.noStrategies')}</Typography.Text>
      ) : (
        <div className="strat-grid">
          {strategies.map((s, i) => (
            <StrategyCard key={s.id} strategy={s} locked={s.adminOnly && !isSuper} primary={i === 0} />
          ))}
        </div>
      )}

      {isSuper && <AuthorForm author={editing ? author : null} onClose={() => setEditing(false)} />}
    </div>
  );
}
