import { useState } from 'react';
import { Tabs } from 'antd';
import { useAdminDashboard, type AdminUser } from '../../entities/admin/api/admin';
import { AdminOverviewCards } from '../../widgets/admin/AdminOverviewCards';
import { AuthorsCard } from '../../widgets/authors-admin/AuthorsCard';
import { InstrumentsCard } from '../../widgets/instruments-admin/InstrumentsCard';
import { BannersCard } from '../../widgets/banners-admin/BannersCard';
import { ResetRequestsCard } from '../../widgets/admin/ResetRequestsCard';
import { TelegramMiniAppCard } from '../../widgets/admin/TelegramMiniAppCard';
import { UserDetailDrawer } from '../../widgets/admin/UserDetailDrawer';
import { UserFormModal } from '../../widgets/admin/UserFormModal';
import { UsersTable } from '../../widgets/admin/UsersTable';
import { SignalChannelsCard } from '../../widgets/signal-channels/SignalChannelsCard';
import { useT } from '../../shared/i18n';

/** The super admin's own window: every account's results, user management and password-reset requests. */
export function AdminPage() {
  const t = useT();
  const { data, isLoading } = useAdminDashboard();
  const users = data?.users ?? [];

  const [viewing, setViewing] = useState<string | null>(null);
  const [form, setForm] = useState<{ open: boolean; user: AdminUser | null }>({ open: false, user: null });

  const openEditById = (accountId: string) => {
    const user = users.find((u) => u.id === accountId);
    if (user) setForm({ open: true, user });
  };

  return (
    <>
      <div className="page">
        <Tabs
          defaultActiveKey="overview"
          destroyOnHidden={false}
          items={[
            {
              key: 'overview',
              label: t('admin.tabOverview'),
              children: (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                  <AdminOverviewCards overview={data?.overview} loading={isLoading} />
                  <ResetRequestsCard onSetPassword={openEditById} />
                  <TelegramMiniAppCard />
                </div>
              ),
            },
            {
              key: 'users',
              label: `${t('admin.users')} (${users.length})`,
              children: (
                <UsersTable
                  users={users}
                  loading={isLoading}
                  onView={(u) => setViewing(u.id)}
                  onEdit={(u) => setForm({ open: true, user: u })}
                  onCreate={() => setForm({ open: true, user: null })}
                />
              ),
            },
            { key: 'telegram', label: 'Telegram', children: <SignalChannelsCard /> },
            { key: 'authors', label: t('admin.tabAuthors'), children: <AuthorsCard /> },
            { key: 'instruments', label: t('admin.tabInstruments'), children: <InstrumentsCard /> },
            { key: 'banners', label: t('admin.tabBanners'), children: <BannersCard /> },
          ]}
        />
      </div>
      <UserDetailDrawer userId={viewing} onClose={() => setViewing(null)} />
      <UserFormModal open={form.open} user={form.user} onClose={() => setForm({ open: false, user: null })} />
    </>
  );
}
