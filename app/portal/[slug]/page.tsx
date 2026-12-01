import FactorySyntheticProjectPanel from '@/app/portal/components/FactorySyntheticProjectPanel';
import { resolveFactoryWorkflowProjectId, isFactoryPreviewStorageEnabled } from '@/lib/factory-synthetic-project-access.mjs';
import { portalContentDefault } from '@/lib/bricks/content-portal';
import Link from 'next/link';
import Tb3MerchSales from '@/app/portal/components/Tb3MerchSales';
import { redirect } from 'next/navigation';
import { getPortalCaptures } from '@/lib/capture-records';
import { getClientSuccessProfile } from '@/lib/client-success';
import PasswordChangeModal from './PasswordChangeModal';
import { PortalShell, NAVY } from '@/lib/chassis/PortalShell';
import { requirePortalModule } from '@/lib/modules/portal-modules';
import EAPortalHubCards from '@/app/portal/components/EAPortalHubCards';
import PortalHomeExperience from '@/app/portal/components/PortalHomeExperience';
import { PortalSubpage } from '@/app/portal/components/PortalSubpage';
import AmandaMemberHome from '@/app/portal/[slug]/member/AmandaMemberHome';
import {
  PortalPersonalityRail,
  orderDashboardSections,
} from '@/app/portal/components/PortalPersonalityDashboard';
import { resolvePortalWorkspaceChrome } from '@/lib/platform/portal-workspace';
import { MetricBoxIcon, MetricUsersIcon } from '@/lib/chassis/PortalNavIcons';
import { getCtpSubmissionForPortal } from '@/lib/ctp-submissions';
import { resolveCtpClientLandingPath } from '@/lib/ctp-opportunity-routes';
import './ea-portal.css';

export const dynamic = 'force-dynamic';

function barHeights(count: number): number[] {
  const base = Math.max(1, count);
  return [0.45, 0.62, 0.55, 0.78, 0.68, 0.92, 0.7, 0.85, 0.6, 0.75, 0.8, 1].map((n) =>
    Math.round(n * (40 + base * 4)),
  );
}

export default async function PortalPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ factoryProjectId?: string }>;
}) {
  const { slug } = await params;
  if (slug === 'ea-factory-preview-synthetic' && isFactoryPreviewStorageEnabled()) {
    const projectId = resolveFactoryWorkflowProjectId((await searchParams).factoryProjectId);
    if (projectId) return <main className="mx-auto max-w-3xl px-6 py-8">
      <FactorySyntheticProjectPanel slug={slug} moduleId="dashboard" projectId={projectId} storageMode="preview" />
    </main>;
  }

  const { client, session } = await requirePortalModule(slug, 'dashboard');
  // Read back tenant-specific durable defaults after module authorization.
  const certifiedContent = slug.toLowerCase().startsWith('amanda-catherine')
    ? null : await portalContentDefault(slug, 'dashboard');

  // Amanda's canonical portal home renders directly here. Do not redirect this
  // route to /member: Client Experience navigation points back to this route,
  // and redirecting it creates a browser prefetch/render loop.
  if (slug.toLowerCase().startsWith('amanda-catherine')) {
    const firstName = client.clientName?.split(' ')[0] || 'Amanda';
    const isAdministrator = session.role === 'admin' || session.role === 'owner';
    return (
      <PortalSubpage
        slug={slug}
        active="member"
        kicker="Amanda Catherine"
        title={`Welcome, ${firstName}`}
        lede={
          isAdministrator
            ? 'Your business, clients, programs, and next steps in one place.'
            : 'Your programs, appointments, files, payments, and next steps in one place.'
        }
        firstName={firstName}
        hideBackLink={isAdministrator}
      >
        <AmandaMemberHome
          slug={slug}
          email={session.email || client.email}
          role={session.role}
        />
      </PortalSubpage>
    );
  }

  // CTP intake clients belong in the branded CTP workspace — not the Simplifi hub home.
  const ctpSubmission = await getCtpSubmissionForPortal({
    portalSlug: slug,
    email: session.email ?? client.email,
  });
  if (ctpSubmission) {
    redirect(resolveCtpClientLandingPath(slug));
  }

  const [profile, captures, chrome] = await Promise.all([
    getClientSuccessProfile(client),
    getPortalCaptures(slug, 10),
    resolvePortalWorkspaceChrome(slug),
  ]);

  const firstName = client.clientName.split(' ')[0] ?? client.clientName;
  const opportunities = captures.filter((c) => c.considerSlug || c.shareUrl);
  const onboardingPct = profile.operationalHealth;
  const bars = barHeights(captures.length);

  const paymentDateFormatted = client.paymentDate
    ? new Date(client.paymentDate + 'T12:00:00').toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : 'N/A';

  const isActive = client.portalAccessStatus === 'Active';
  const supportEmail = process.env.SUPPORT_EMAIL ?? 'freedom@efficiencyarchitects.online';

  const blocks = {
    todaysFocus: (
      <>
        {certifiedContent && certifiedContent.title !== 'Your workspace' ?
          <section className="ep-module-card" aria-label="Workspace title">
            <p className="ep-module-card-title">{certifiedContent.title}</p>
          </section> : null}
        <PortalPersonalityRail slug={slug} chrome={chrome} isEmpty={captures.length === 0} />
        <section className="ep-metrics-grid">
          <div className="ep-metric-card">
            <div className="ep-metric-icon">
              <MetricUsersIcon />
            </div>
            <div className="ep-metric-body">
              <div>
                <p className="ep-metric-label">Operational Health</p>
                <p className="ep-metric-value">{profile.operationalHealth}</p>
              </div>
              <span className="ep-metric-badge ep-metric-badge-up">+{onboardingPct}%</span>
            </div>
          </div>
          <div className="ep-metric-card">
            <div className="ep-metric-icon">
              <MetricBoxIcon />
            </div>
            <div className="ep-metric-body">
              <div>
                <p className="ep-metric-label">Opportunities</p>
                <p className="ep-metric-value">{opportunities.length}</p>
              </div>
              <span className="ep-metric-badge ep-metric-badge-neutral">Live</span>
            </div>
          </div>
          <div className="ep-metric-card">
            <div className="ep-metric-icon">
              <MetricBoxIcon />
            </div>
            <div className="ep-metric-body">
              <div>
                <p className="ep-metric-label">Captures</p>
                <p className="ep-metric-value">{captures.length}</p>
              </div>
              <span className="ep-metric-badge ep-metric-badge-up">Simplifi</span>
            </div>
          </div>
          <div className="ep-metric-card">
            <div className="ep-metric-icon">
              <MetricUsersIcon />
            </div>
            <div className="ep-metric-body">
              <div>
                <p className="ep-metric-label">Portal</p>
                <p className="ep-metric-value" style={{ fontSize: '1.1rem' }}>
                  {isActive ? 'Active' : client.portalAccessStatus}
                </p>
              </div>
              <span className={`ep-metric-badge ${isActive ? 'ep-metric-badge-up' : 'ep-metric-badge-neutral'}`}>
                {isActive ? 'OK' : 'Review'}
              </span>
            </div>
          </div>
        </section>
      </>
    ),
    decisionsRequired: (
      <PortalHomeExperience
        slug={slug}
        captureCount={captures.length}
        opportunityCount={opportunities.length}
      />
    ),
    executiveBriefing: (
      <div className="ep-dashboard-grid">
        <div className="ep-panel">
          <div className="ep-panel-head">
            <div>
              <h2 className="ep-panel-title">Capture activity</h2>
              <p className="ep-panel-sub">Simplifi? captures over recent months</p>
            </div>
          </div>
          <div className="ep-bar-chart" aria-hidden>
            {bars.map((h, i) => (
              <div key={i} className="ep-bar" style={{ height: `${h}px` }} />
            ))}
          </div>
        </div>

        <div className="ep-panel">
          <div className="ep-panel-head">
            <div>
              <h2 className="ep-panel-title">Monthly target</h2>
              <p className="ep-panel-sub">Onboarding & operational rhythm</p>
            </div>
          </div>
          <div className="ep-target-ring" style={{ ['--pct' as string]: `${onboardingPct}%` }}>
            <span className="ep-target-value">{onboardingPct}%</span>
          </div>
          <p className="ep-placeholder-text" style={{ textAlign: 'center' }}>
            {profile.summary}
          </p>
          <Link href={`/portal/${slug}/pulse`} className="ep-pulse-cta" style={{ display: 'flex', justifyContent: 'center' }}>
            View Pulse scores
          </Link>
        </div>
      </div>
    ),
    recentWork: (
      <div className="ep-panel" style={{ marginBottom: 24 }}>
        <div className="ep-panel-head">
          <div>
            <h2 className="ep-panel-title">Recent captures</h2>
            <p className="ep-panel-sub">Latest Simplifi? assets and share links</p>
          </div>
          <Link href={`/portal/${slug}/simplifi`} className="ep-pulse-cta ep-pulse-cta-outline" style={{ marginTop: 0 }}>
            See all
          </Link>
        </div>
        {captures.length === 0 ? (
          <p className="ep-placeholder-text">{chrome.emptyStateLanguage}</p>
        ) : (
          <table className="ep-data-table">
            <thead>
              <tr>
                <th>Asset</th>
                <th>Type</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {captures.slice(0, 5).map((c) => (
                <tr key={c.id}>
                  <td>{c.businessName || c.title || 'Capture'}</td>
                  <td>{c.captureType}</td>
                  <td>
                    <span
                      className={`ep-table-status ${
                        c.status === 'Routed'
                          ? 'ep-table-status-delivered'
                          : c.status === 'Archived'
                            ? 'ep-table-status-canceled'
                            : 'ep-table-status-pending'
                      }`}
                    >
                      {c.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    ),
    workspaceDock: (
      <>
        {slug === 'tarris' ? <Tb3MerchSales /> : null}
        <EAPortalHubCards slug={slug} />

        <div className="ep-bento">
          <div className="ep-bento-span-8">
            <div className="ep-card ep-card-accent">
              <p className="ep-card-title">Simplifi? ? Magnifi?</p>
              <p className="ep-placeholder-text" style={{ color: 'rgba(255,255,255,0.85)' }}>
                Capture any marketing asset and generate a shareable Opportunity Experience for
                prospects ? stored in Pulse automatically.
              </p>
              <Link href={`/portal/${slug}/simplifi`} className="ep-pulse-cta">
                {chrome.startLabel}
              </Link>
            </div>
          </div>

          <div className="ep-bento-span-4">
            <div className="ep-card">
              <p className="ep-card-title">Account</p>
              <table className="ep-info-table">
                <tbody>
                  <tr>
                    <td className="ep-info-label">Package</td>
                    <td className="ep-info-value">{client.packagePurchased}</td>
                  </tr>
                  <tr>
                    <td className="ep-info-label">Member since</td>
                    <td className="ep-info-value">{paymentDateFormatted}</td>
                  </tr>
                  <tr>
                    <td className="ep-info-label">Status</td>
                    <td className="ep-info-value">
                      <span className={`ep-status ${isActive ? 'ep-status-active' : 'ep-status-pending'}`}>
                        {client.portalAccessStatus}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="ep-card" style={{ marginTop: 16 }}>
          <p className="ep-card-title">Support</p>
          <p className="ep-placeholder-text">
            Questions? Reach your advisor at{' '}
            <a href={`mailto:${supportEmail}`} style={{ color: NAVY, fontWeight: 700 }}>
              {supportEmail}
            </a>
          </p>
        </div>
      </>
    ),
  };

  return (
    <PortalShell slug={slug} active="home" firstName={firstName} chrome={chrome}>
      <main className="ep-main">
        {orderDashboardSections(chrome.sectionOrder, blocks)}
      </main>
      {!client.passwordChanged && <PasswordChangeModal />}
    </PortalShell>
  );
}
