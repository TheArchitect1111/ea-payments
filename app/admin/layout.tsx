import AdminWorkspaceShell from './_components/AdminWorkspaceShell';
import GuidedTour from './_components/GuidedTour';
import { redirect } from 'next/navigation';
import { getAdminPageUser } from '@/lib/admin-page-auth';
import { can, normalizeAdminRole } from '@/lib/rbac';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getAdminPageUser();
  if (user && !can(normalizeAdminRole(user.role), 'admin:access')) redirect('/review/marketing');
  return (
    <AdminWorkspaceShell>
      <GuidedTour />
      {children}
    </AdminWorkspaceShell>
  );
}
