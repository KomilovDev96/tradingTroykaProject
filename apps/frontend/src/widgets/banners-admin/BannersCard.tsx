import { useState } from 'react';
import { App, Button, Card, Empty, Popconfirm, Space, Spin, Switch, Tag, Typography } from 'antd';
import { ArrowDownOutlined, ArrowUpOutlined } from '@ant-design/icons';
import { useAllBannersQuery, useDeleteBanner, useReorderBanners, useUpdateBanner, type BannerDTO } from '../../entities/banner/api/banners';
import { useT } from '../../shared/i18n';
import { BannerForm } from './BannerForm';

function statusOf(b: BannerDTO, now = Date.now()): 'active' | 'off' | 'scheduled' | 'expired' {
  if (!b.active) return 'off';
  if (b.startsAt && now < Date.parse(b.startsAt)) return 'scheduled';
  if (b.endsAt && now > Date.parse(b.endsAt)) return 'expired';
  return 'active';
}
const STATUS_COLOR = { active: 'green', off: 'default', scheduled: 'blue', expired: 'red' } as const;

/** Super admin: home-page banners — list, create, edit, reorder, enable/disable, delete. */
export function BannersCard() {
  const t = useT();
  const { message } = App.useApp();
  const { data, isLoading } = useAllBannersQuery();
  const remove = useDeleteBanner();
  const update = useUpdateBanner();
  const reorder = useReorderBanners();
  const [editing, setEditing] = useState<BannerDTO | 'new' | null>(null);
  const banners = data ?? [];

  const run = async (p: Promise<unknown>) => {
    try {
      await p;
    } catch {
      message.error(t('banners.failed'));
    }
  };
  const move = (i: number, dir: -1 | 1) => {
    const ids = banners.map((b) => b.id);
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    void run(reorder.mutateAsync(ids));
  };

  return (
    <Card
      title={t('banners.title')}
      extra={
        <Button type="primary" size="small" onClick={() => setEditing('new')}>
          {t('banners.add')}
        </Button>
      }
    >
      <Typography.Paragraph type="secondary">{t('banners.hint')}</Typography.Paragraph>
      {isLoading ? (
        <Spin />
      ) : banners.length === 0 ? (
        <Empty description={t('banners.empty')} />
      ) : (
        <ul className="banner-rows">
          {banners.map((b, i) => {
            const status = statusOf(b);
            return (
              <li key={b.id} className="banner-row">
                <div className="banner-row__main">
                  <img src={b.image} alt="" className="banner-thumb" />
                  <div style={{ minWidth: 0 }}>
                    <Typography.Text strong style={{ display: 'block' }} ellipsis>
                      {b.title || t('banners.untitled')}
                    </Typography.Text>
                    <Tag color={STATUS_COLOR[status]}>{t(`banners.status.${status}` as const)}</Tag>
                    {b.linkUrl && (
                      <Typography.Text type="secondary" ellipsis style={{ display: 'block' }}>
                        {b.linkUrl}
                      </Typography.Text>
                    )}
                  </div>
                </div>
                <Space wrap className="banner-row__actions">
                  <Button size="small" icon={<ArrowUpOutlined />} aria-label={t('banners.moveUp')} disabled={i === 0 || reorder.isPending} onClick={() => move(i, -1)} />
                  <Button size="small" icon={<ArrowDownOutlined />} aria-label={t('banners.moveDown')} disabled={i === banners.length - 1 || reorder.isPending} onClick={() => move(i, 1)} />
                  <Switch size="small" checked={b.active} aria-label={t('banners.fieldActive')} onChange={(active) => void run(update.mutateAsync({ id: b.id, active }))} />
                  <Button size="small" onClick={() => setEditing(b)}>
                    {t('banners.edit')}
                  </Button>
                  <Popconfirm title={t('banners.deleteConfirm')} okText={t('banners.delete')} cancelText={t('banners.cancel')} onConfirm={() => void run(remove.mutateAsync(b.id))}>
                    <Button size="small" danger>
                      {t('banners.delete')}
                    </Button>
                  </Popconfirm>
                </Space>
              </li>
            );
          })}
        </ul>
      )}
      <BannerForm banner={editing} onClose={() => setEditing(null)} />
    </Card>
  );
}
