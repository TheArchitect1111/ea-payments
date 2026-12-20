import { cookies } from 'next/headers';
import { EA_ADMIN_COOKIE, parseAdminSession, type AdminSessionUser } from './ea-admin-auth';
import { can, normalizeAdminRole } from './rbac';

export async function hasAdminPageAccess(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(EA_ADMIN_COOKIE)?.value;
  const user = parseAdminSession(token);
  return Boolean(user && can(normalizeAdminRole(user.role), 'admin:access'));
}

export async function getAdminPageUser(): Promise<AdminSessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(EA_ADMIN_COOKIE)?.value;
  return parseAdminSession(token);
}
