import { useState } from 'react';
import { useAdminDashboard, type AdminUser } from '../../entities/admin/api/admin';
import { AdminOverviewCards } from '../../widgets/admin/AdminOverviewCards';
import { AuthorsCard } from '../../widgets/authors-admin/AuthorsCard';
import { ResetRequestsCard } from '../../widgets/admin/ResetRequestsCard';
import { UserDetailDrawer } from '../../widgets/admin/UserDetailDrawer';
import { UserFormModal } from '../../widgets/admin/UserFormModal';
import { UsersTable } from '../../widgets/admin/UsersTable';

/** The super admin's own window: every account's results, user management and password-reset requests. */
export function AdminPage() {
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
      <div className="page" style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <AdminOverviewCards overview={data?.overview} loading={isLoading} />
          <UsersTable
            users={users}
            loading={isLoading}
            onView={(u) => setViewing(u.id)}
            onEdit={(u) => setForm({ open: true, user: u })}
            onCreate={() => setForm({ open: true, user: null })}
          />
          <AuthorsCard />
          <ResetRequestsCard onSetPassword={openEditById} />
        </div>
      <UserDetailDrawer userId={viewing} onClose={() => setViewing(null)} />
      <UserFormModal open={form.open} user={form.user} onClose={() => setForm({ open: false, user: null })} />
    </>
  );
}
