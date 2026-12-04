import { Avatar, Button, Card, Col, Row, Space, Tag, Typography } from 'antd';
import { Link } from 'react-router-dom';
import { useMeQuery } from '../../entities/session/api/session';
import { useAuthorBook, type AuthorDTO } from '../../entities/author/api/authors';
import { CATALOG } from '../../entities/strategy/model/catalog';
import { strategyColor } from '../../entities/strategy/model/types';
import { useT } from '../../shared/i18n';

/** The showcase: strategies grouped by author. Each card leads to the strategy's Analysis / Entries tabs. */
export function StrategiesPage() {
  const t = useT();
  const isAdmin = useMeQuery().data?.role === 'SUPERADMIN';
  const { authors, authorOf } = useAuthorBook();
  const noAuthor: AuthorDTO = { id: '', name: t('authors.none'), bio: '', avatar: null, color: '#8c8c8c', sortOrder: 99 };
  const groups = [...authors, noAuthor]
    .map((author) => ({ author, list: CATALOG.filter((s) => (authorOf(s.id)?.id ?? '') === author.id) }))
    .filter((g) => g.list.length > 0);

  return (
    <Space orientation="vertical" size="large" className="page">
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

      {groups.map(({ author, list }, gi) => {
        return (
          <section key={author.id}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 12 }}>
              <Avatar
                size={52}
                src={author.avatar ?? undefined}
                style={{ background: author.color, fontWeight: 700, flexShrink: 0, minWidth: 52 }}
              >
                {author.name.trim().slice(0, 2).toUpperCase()}
              </Avatar>
              <div style={{ minWidth: 0 }}>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {t('strat.by')}
                </Typography.Text>
                <Typography.Title level={4} style={{ margin: 0 }}>
                  {author.name}
                </Typography.Title>
                <Typography.Text type="secondary">{author.bio}</Typography.Text>
              </div>
              <Tag style={{ marginInlineStart: 'auto' }}>{t('strat.count', { n: list.length })}</Tag>
            </div>
            <Row gutter={[16, 16]}>
              {list.map((s, si) => {
                const locked = s.adminOnly && !isAdmin;
                return (
                  <Col key={s.id} xs={24} md={12}>
                    <Card
                      hoverable={!locked}
                      className={gi === 0 && si === 0 && !locked ? 'card-primary' : undefined}
                      style={{ height: '100%', opacity: locked ? 0.6 : 1 }}
                      styles={{ body: { display: 'flex', flexDirection: 'column', gap: 10, height: '100%' } }}
                    >
                      <Space wrap>
                        <Tag color={strategyColor(s.id)}>{t(s.tagKey)}</Tag>
                        {s.adminOnly && <Tag>{t('strat.adminOnly')}</Tag>}
                      </Space>
                      <Typography.Title level={4} className="strategy-card-title" style={{ margin: 0, fontSize: 20 }}>
                        {t(s.nameKey)}
                      </Typography.Title>
                      <Typography.Paragraph type="secondary" style={{ flex: 1, margin: 0 }}>
                        {t(s.descKey)}
                      </Typography.Paragraph>
                      <Link to={`/strategies/${s.id}`}>
                        <Button type="primary" block disabled={locked}>
                          {t('strat.open')}
                        </Button>
                      </Link>
                    </Card>
                  </Col>
                );
              })}
            </Row>
          </section>
        );
      })}
    </Space>
  );
}
