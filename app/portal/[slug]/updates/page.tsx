import FinalBrickPanel from '@/app/portal/components/FinalBrickPanel';
import { getContentRequestsForClient } from '@/lib/airtable';
import { PortalShell, NAVY, GOLD } from '@/lib/chassis/PortalShell';
import { PortalModuleChromeStrip } from '@/lib/chassis/PortalChromeContext';
import { requirePortalModule } from '@/lib/modules/portal-modules';
import UpdateHubExperience from '@/app/portal/components/UpdateHubExperience';
import UpdateHubFeed from '@/app/portal/components/UpdateHubFeed';
import AmandaSiteUpdateHub from '@/app/portal/components/AmandaSiteUpdateHub';
import { getPublishedFeedItems, getPendingRequests } from '@/lib/update-hub-feed';
import { UPDATE_HUB_CHANNEL_LABELS, UPDATE_HUB_CHANNELS } from '@/lib/update-hub-channels';
import { getAmandaSiteContent } from '@/lib/amanda-catherine/site-content';
import FactorySyntheticProjectPanel from '@/app/portal/components/FactorySyntheticProjectPanel';
import { factoryProjectWorkflowMode, resolveFactoryWorkflowProjectId } from '@/lib/factory-synthetic-project-access.mjs';
import '../ea-portal.css';

export const dynamic = 'force-dynamic';

function fmtDate(value?: string): string {
  if (!value) return 'Pending';
  return new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export default async function UpdatesPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams?: Promise<{ factoryProjectId?: string | string[] }> }) {
  const { slug } = await params;
  const query = await searchParams;
  const workflowMode = factoryProjectWorkflowMode();
  const projectId = resolveFactoryWorkflowProjectId(query?.factoryProjectId);
  const { client } = await requirePortalModule(slug, 'update-hub');

  if (slug.toLowerCase().startsWith('amanda-catherine')) {
    const content = await getAmandaSiteContent();
    return (
      <PortalShell slug={slug} active="updates">
        <main className="ep-main">
          <PortalModuleChromeStrip />
          {projectId ? <FactorySyntheticProjectPanel slug={slug} moduleId="update-hub" projectId={projectId} storageMode={workflowMode!} /> : null}
        {!slug.startsWith('amanda-catherine') ? <FinalBrickPanel kind="update-hub" title="update-hub workspace" /> : null}
          <AmandaSiteUpdateHub slug={slug} initialContent={content} />
        </main>
      </PortalShell>
    );
  }

  const requests = await getContentRequestsForClient(client.id);
  const publishedFeed = getPublishedFeedItems(requests);
  const pendingRequests = getPendingRequests(requests);
  const pending = pendingRequests.length;
  const published = publishedFeed.length;
  const scheduled = requests.filter((r) => r.status === 'Scheduled').length;

  return (
    <PortalShell slug={slug} active="updates">
      <main className="ep-main">
        <PortalModuleChromeStrip />
        {projectId ? <FactorySyntheticProjectPanel slug={slug} moduleId="update-hub" projectId={projectId} storageMode={workflowMode!} /> : null}
        <div className="ep-welcome">
          <p className="ep-welcome-label">Update Hub™</p>
          <h1 className="ep-welcome-heading">Communications & Requests</h1>
          <p className="ep-pulse-summary" style={{ marginTop: '0.75rem' }}>
            Channels:{' '}
            {UPDATE_HUB_CHANNELS.map((ch) => UPDATE_HUB_CHANNEL_LABELS[ch]).join(' · ')}. Update Hub
            is the communication backbone for members, staff, volunteers, stakeholders, and the
            organization.
          </p>
        </div>

        <div className="ep-pulse-grid">
          {[
            ['Pending Requests', pending],
            ['Published Updates', published],
            ['Scheduled Updates', scheduled],
            ['Total Requests', requests.length],
          ].map(([label, value]) => (
            <div key={label as string} className="ep-card ep-pulse-score-card">
              <p className="ep-card-title">{label as string}</p>
              <p className="ep-pulse-score-number" style={{ color: NAVY }}>
                {value as number}
              </p>
            </div>
          ))}
        </div>

        <UpdateHubFeed items={publishedFeed} organizationName={client.organization ?? client.clientName} />
        <UpdateHubExperience slug={slug} requestCount={requests.length} />

        <div className="mt-2 flex flex-wrap gap-3">
          <a
            href={`/portal/${slug}/updates/new`}
            className="ep-pulse-cta"
            style={{ backgroundColor: GOLD, color: NAVY }}
          >
            Submit Update Request
          </a>
          <a
            href={`/portal/${slug}/updates/enhancement`}
            className="ep-pulse-cta"
            style={{ backgroundColor: NAVY, color: GOLD }}
          >
            Request Enhancement
          </a>
        </div>

        {pendingRequests.length > 0 && (
          <div className="ep-card mt-6">
            <p className="ep-card-title">Your requests in progress</p>
            <div className="overflow-x-auto">
              <table className="ep-info-table w-full min-w-[720px] text-left text-sm">
                <thead>
                  <tr>
                    <th className="ep-info-label px-0 py-2">Request Type</th>
                    <th className="ep-info-label px-0 py-2">Title</th>
                    <th className="ep-info-label px-0 py-2">Status</th>
                    <th className="ep-info-label px-0 py-2">Submitted</th>
                    <th className="ep-info-label px-0 py-2">Published</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingRequests.slice(0, 20).map((request) => (
                    <tr key={request.id}>
                      <td className="ep-info-value py-3">{request.requestType}</td>
                      <td className="ep-info-value py-3">{request.title}</td>
                      <td className="ep-info-value py-3">
                        <span className="bg-neutral-100 px-2 py-1 text-xs font-bold uppercase tracking-wider text-neutral-600">
                          {request.status}
                        </span>
                      </td>
                      <td className="ep-info-value py-3 text-neutral-500">{fmtDate(request.dateSubmitted)}</td>
                      <td className="ep-info-value py-3 text-neutral-500">{fmtDate(request.datePublished)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </PortalShell>
  );
}
