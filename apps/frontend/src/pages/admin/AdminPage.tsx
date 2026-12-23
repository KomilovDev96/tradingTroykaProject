import { useState } from 'react';
import { Typography } from 'antd';
import { Navigate, useLocation } from 'react-router-dom';
import { useAdminDashboard, type AdminUser } from '../../entities/admin/api/admin';
import { AdminOverviewCards } from '../../widgets/admin/AdminOverviewCards';
import { AuthorsCard } from '../../widgets/authors-admin/AuthorsCard';
import { InstrumentsCard } from '../../widgets/instruments-admin/InstrumentsCard';
import { BannersCard } from '../../widgets/banners-admin/BannersCard';
import { RobotsCard } from '../../widgets/robots-admin/RobotsCard';
import { ResetRequestsCard } from '../../widgets/admin/ResetRequestsCard';
import { UserDetailDrawer } from '../../widgets/admin/UserDetailDrawer';
import { UserFormModal } from '../../widgets/admin/UserFormModal';
import { UsersTable } from '../../widgets/admin/UsersTable';
import { TelegramSettings } from '../../widgets/signal-channels/TelegramSettings';
import { useT } from '../../shared/i18n';
import { ADMIN_SECTIONS, adminTitle } from './sections';

/** The super admin's own window: every account's results, user management and password-reset requests. */
export function AdminPage() {
  const t = useT();
  const { data, isLoading } = useAdminDashboard();
  const users = data?.users ?? [];
  const { pathname } = useLocation();
  const current = ADMIN_SECTIONS.find((x) => x.path === pathname.replace(/\/$/, ''));

  const [viewing, setViewing] = useState<string | null>(null);
  const [form, setForm] = useState<{ open: boolean; user: AdminUser | null }>({ open: false, user: null });

  const openEditById = (accountId: string) => {
    const user = users.find((u) => u.id === accountId);
    if (user) setForm({ open: true, user });
  };

  if (!current) return <Navigate to="/admin" replace />;

  return (
    <>
      <div className="page">
        <Typography.Title level={4} style={{ marginTop: 0 }}>
          {adminTitle(t, current)}
          {current.id === 'users' && ` (${users.length})`}
        </Typography.Title>
        <div className="admin-body">
          {current.id === 'overview' && (
            <>
              <AdminOverviewCards overview={data?.overview} loading={isLoading} />
              <ResetRequestsCard onSetPassword={openEditById} />
            </>
          )}
          {current.id === 'users' && (
            <UsersTable
              users={users}
              loading={isLoading}
              onView={(u) => setViewing(u.id)}
              onEdit={(u) => setForm({ open: true, user: u })}
              onCreate={() => setForm({ open: true, user: null })}
            />
          )}
          {current.id === 'telegram' && <TelegramSettings />}
          {current.id === 'robots' && <RobotsCard />}
          {current.id === 'authors' && <AuthorsCard />}
          {current.id === 'instruments' && <InstrumentsCard />}
          {current.id === 'banners' && <BannersCard />}
        </div>
      </div>
      <UserDetailDrawer userId={viewing} onClose={() => setViewing(null)} />
      <UserFormModal open={form.open} user={form.user} onClose={() => setForm({ open: false, user: null })} />
    </>
  );
}
