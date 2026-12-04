import { Avatar, Button, Card, Col, Row, Space, Tag, Typography } from 'antd';
import { Link } from 'react-router-dom';
import { useMeQuery } from '../../entities/session/api/session';
import { AUTHORS, CATALOG } from '../../entities/strategy/model/catalog';
import { strategyColor } from '../../entities/strategy/model/types';
import { useT } from '../../shared/i18n';

/** The showcase: strategies grouped by author. Each card leads to the strategy's Analysis / Entries tabs. */
export function StrategiesPage() {
  const t = useT();
  const isAdmin = useMeQuery().data?.role === 'SUPERADMIN';

  return (
    <Space orientation="vertical" size="large" className="page">
      <div>
        <Typography.Title level={3} style={{ marginBottom: 4 }}>
          {t('strat.title')}
        </Typography.Title>
        <Typography.Text type="secondary">{t('strat.subtitle')}</Typography.Text>
      </div>

      {AUTHORS.map((author) => {
        const list = CATALOG.filter((s) => s.authorId === author.id);
        return (
          <section key={author.id}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 12 }}>
              <Avatar size={52} src={author.avatarUrl} style={{ background: author.color, fontWeight: 700 }}>
                {author.initials}
              </Avatar>
              <div style={{ minWidth: 0 }}>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {t('strat.by')}
                </Typography.Text>
                <Typography.Title level={4} style={{ margin: 0 }}>
                  {t(author.nameKey)}
                </Typography.Title>
                <Typography.Text type="secondary">{t(author.bioKey)}</Typography.Text>
              </div>
              <Tag style={{ marginInlineStart: 'auto' }}>{t('strat.count', { n: list.length })}</Tag>
            </div>
            <Row gutter={[16, 16]}>
              {list.map((s) => {
                const locked = s.adminOnly && !isAdmin;
                return (
                  <Col key={s.id} xs={24} md={12}>
                    <Card
                      hoverable={!locked}
                      style={{ height: '100%', opacity: locked ? 0.6 : 1 }}
                      styles={{ body: { display: 'flex', flexDirection: 'column', gap: 10, height: '100%' } }}
                    >
                      <Space wrap>
                        <Tag color={strategyColor(s.id)}>{t(s.tagKey)}</Tag>
                        {s.adminOnly && <Tag>{t('strat.adminOnly')}</Tag>}
                      </Space>
                      <Typography.Title level={5} style={{ margin: 0 }}>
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
