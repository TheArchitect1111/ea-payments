import { notFound } from 'next/navigation';
import {getAdminPageUser} from '@/lib/admin-page-auth';
import {adminCan} from '@/lib/admin-session-guard';
import QrGenerator from './QrGenerator';

export const dynamic = 'force-dynamic';

export default async function BrandedQrPreview() {
  if (process.env.VERCEL_ENV !== 'preview' || process.env.VERCEL_GIT_COMMIT_REF !== 'ea/agent-manager-run2-20261208') notFound();
  const admin=await getAdminPageUser();
  if(!admin || !adminCan(admin,'admin:manage'))notFound();
  return <QrGenerator />;
}
