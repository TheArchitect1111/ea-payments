import { cookies } from 'next/headers';
import { NAVY, GOLD } from '@/lib/design-system';
import Link from 'next/link';
import AdminLogin from '../../master/AdminLogin';
import { getAdminPageUser } from '@/lib/admin-page-auth';
import { eacpAdminPageContext } from '@/lib/eacp-admin-access';
import {
  FACTORY_PREVIEW_TENANT_COOKIE,
  listFactoryPreviewAdminTenants,
  resolveFactoryPreviewMasterAdmin,
  type FactoryPreviewAdminTenant,
} from '@/lib/factory-preview-master-admin';
import type { EACPStoreContext } from '@/lib/eacp-store';
import { listEACPLaunches } from '@/lib/eacp-launch';
import { isFactoryPreviewStorageEnabled } from '@/lib/factory-synthetic-project-access.mjs';
import LaunchesClient from './LaunchesClient';
import PreviewTenantSelector from './PreviewTenantSelector';

export const dynamic = 'force-dynamic';

export default async function EACPLaunchesPage() {
  const previewMode = isFactoryPreviewStorageEnabled();
  let context: EACPStoreContext | undefined;
  let previewTenants: FactoryPreviewAdminTenant[] = [];
  let selectedOrganizationId: string | undefined;

  if (previewMode) {
    const user = await getAdminPageUser();
    if (!user) return <AdminLogin />;
    const tenantResult = await listFactoryPreviewAdminTenants(user);
    if (!tenantResult.ok) {
      return <main className="p-8 text-sm font-semibold text-red-700" role="alert">{tenantResult.error}</main>;
    }
    previewTenants = tenantResult.tenants;
    if (previewTenants.length === 0) {
      return <main className="p-8 text-sm font-semibold text-red-700" role="alert">No active mapped Factory Preview membership is available for this admin.</main>;
    }

    const cookieJar = await cookies();
    const selectedCookie = cookieJar.get(FACTORY_PREVIEW_TENANT_COOKIE)?.value;
    const selectedTenant = previewTenants.find((tenant) => tenant.organizationId === selectedCookie);
    if (!selectedTenant && (previewTenants.length > 1 || selectedCookie)) {
      return (
        <main className="min-h-screen bg-[#FAF8F3] p-6 text-neutral-900">
          <section className="mx-auto mt-16 max-w-2xl space-y-4">
            <h1 className="text-3xl font-black" style={{ color: NAVY }}>Choose a Preview tenant</h1>
            <p className="text-sm leading-6 text-neutral-600">
              Select an isolated Preview tenant for this workflow. Your active membership is checked on every request.
            </p>
            <PreviewTenantSelector tenants={previewTenants} />
          </section>
        </main>
      );
    }

    selectedOrganizationId = selectedTenant?.organizationId;
    const preview = await resolveFactoryPreviewMasterAdmin(user, {
      selectedOrganizationId,
    });
    if (!preview.ok) {
      return <main className="p-8 text-sm font-semibold text-red-700" role="alert">{preview.error}</main>;
    }
    context = {
      organizationId: preview.scope.previewOrganizationId,
      actor: { email: preview.scope.actor.email },
    };
  } else {
    const pageContext = await eacpAdminPageContext();
    if (pageContext === null) return <AdminLogin />;
    context = pageContext;
  }

  const launches = await listEACPLaunches(context);

  return (
    <main className="min-h-screen bg-[#FAF8F3] text-neutral-900">
      <section className="border-b border-neutral-200 bg-white px-6 py-8">
        <div className="mx-auto max-w-7xl">
          <p className="text-xs font-bold uppercase tracking-[0.3em]" style={{ color: GOLD }}>
            EA Factory / EACP
          </p>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-4xl font-black tracking-tight" style={{ color: NAVY }}>
                Launches
              </h1>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-neutral-500">
                Master orchestration for protocols, Project Briefs, Skin Briefs, repo recommendations, build packages, and approval queue handoff.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/admin/ea-factory/marketing-reviewers" className="rounded-full bg-white px-4 py-2 text-xs font-bold text-neutral-700 ring-1 ring-neutral-200">
                Marketing Reviewers
              </Link>
              <Link href="/admin/ea-factory" className="rounded-full bg-white px-4 py-2 text-xs font-bold text-neutral-700 ring-1 ring-neutral-200">
                EA Factory
              </Link>
              <Link href="/admin/protocol-center" className="rounded-full bg-white px-4 py-2 text-xs font-bold text-neutral-700 ring-1 ring-neutral-200">
                Protocol Center
              </Link>
              <Link href="/admin/ea-factory/repo-library" className="rounded-full bg-white px-4 py-2 text-xs font-bold text-neutral-700 ring-1 ring-neutral-200">
                Repo Library
              </Link>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-6 py-10">
        {previewMode && previewTenants.length > 1 ? (
          <div className="mb-6">
            <PreviewTenantSelector
              tenants={previewTenants}
              selectedOrganizationId={selectedOrganizationId}
            />
          </div>
        ) : null}
        <LaunchesClient initialLaunches={launches} previewMode={previewMode} />
      </div>
    </main>
  );
}
