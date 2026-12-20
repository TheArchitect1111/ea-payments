import Link from 'next/link';
import AdminLogin from '../../master/AdminLogin';
import { getAdminPageUser } from '@/lib/admin-page-auth';
import { eacpAdminPageContext } from '@/lib/eacp-admin-access';
import { listEACPMarketingReviewers } from '@/lib/eacp-marketing-review-store';
import ReviewerRegistration from './ReviewerRegistration';
import ReviewerInvitation from './ReviewerInvitation';
import { hasAdminPageAccess } from '@/lib/admin-page-auth';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function MarketingReviewersPage() {
  const user = await getAdminPageUser();
  if (user && !(await hasAdminPageAccess())) redirect('/review/marketing');
  if (!user?.email) return <AdminLogin />;
  const context = await eacpAdminPageContext();
  if (context === null) return <AdminLogin />;
  const reviewers = await listEACPMarketingReviewers(context);

  return (
    <main className="min-h-screen bg-[#FAF8F3] px-6 py-10 text-neutral-900">
      <div className="mx-auto max-w-5xl">
        <Link href="/admin/ea-factory/launches" className="text-sm font-bold text-[#1B2B4D]">Back to EACP launches</Link>
        <p className="mt-6 text-xs font-bold uppercase tracking-[0.28em] text-[#C9A844]">EA Guard / Marketing</p>
        <h1 className="mt-2 text-3xl font-black text-[#1B2B4D]">Independent reviewer registration</h1>
        <p className="mb-6 mt-2 max-w-3xl text-sm leading-6 text-neutral-600">The trusted public-key allowlist is provisioned outside application code. This page registers the signed-in reviewer against that allowlist; it does not generate keys or grant release approval.</p>
        <ReviewerRegistration actorEmail={user.email.toLowerCase()} initialReviewers={reviewers} />
        <ReviewerInvitation />
      </div>
    </main>
  );
}
