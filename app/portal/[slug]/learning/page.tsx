import {loadApprovedWelcomeKit} from '@/lib/client-delivery/approved-welcome-kit-store';
import {readWelcomeKitReceipt} from '@/lib/client-delivery/welcome-kit-acknowledgment-store';
import FinalBrickPanel from '@/app/portal/components/FinalBrickPanel';
import Link from 'next/link';
import { requirePortalModule } from '@/lib/modules/portal-modules';
import { PortalSubpage } from '@/app/portal/components/PortalSubpage';
import { listPublishedTrainingForTenant } from '@/lib/training-transformation-store';
import AmandaLearningCenter from './AmandaLearningCenter';
import { roleAtLeast } from '@/lib/rbac';
import { resolveAmandaAudience } from '@/lib/amanda-catherine/audience';
import { getAmandaAssignedCourseIds } from '@/lib/amanda-catherine/client-access';

export const dynamic = 'force-dynamic';

const LEARNING_LINKS = [
  {
    title: 'Simplifi guidance journeys',
    href: '/simplifi/workspace',
    note: 'Step-by-step decision intelligence for your active opportunities.',
  },
  {
    title: 'Resource library',
    href: '',
    note: 'Templates, workspace links, and tools curated for your account.',
  },
  {
    title: 'Operational MRI™ refresher',
    href: '/assessment',
    note: 'Revisit capacity assessment fundamentals and score bands.',
  },
];

export default async function LearningPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { client, session } = await requirePortalModule(slug, 'training');
  const publishedTraining = await listPublishedTrainingForTenant(slug);
  const tenant = session.orgId ? {organizationId:session.orgId,portalSlug:slug} : null;
  const welcomeKit = tenant && session.role ? await loadApprovedWelcomeKit(tenant,session.role) : null;
  const welcomeReceipt = tenant && session.role && session.email && welcomeKit
    ? await readWelcomeKitReceipt({tenant,role:session.role,email:session.email},welcomeKit).catch(()=>null) : null;
  const isAmanda = slug.toLowerCase().startsWith('amanda-catherine');
  const audience = isAmanda
    ? await resolveAmandaAudience({ portalSlug: slug, email: session.email || client.email, role: session.role })
    : null;
  const assignedCourseIds = isAmanda && audience && audience !== 'admin'
    ? await getAmandaAssignedCourseIds(slug, session.email || client.email)
    : [];
  const canAdministerAmandaLearning = Boolean(
    isAmanda && audience === 'admin' || (session.role && roleAtLeast(session.role, 'admin')),
  );

  return (
    <PortalSubpage
      slug={slug}
      active="learning"
      kicker="Training Hub™"
      title="Training & learning"
      lede="Guides, modules, and resources to support adoption — starting with the essentials below."
    >
      {welcomeKit?<section className="ep-module-card">
        <Link className="ep-module-card-title" href={`/portal/${slug}/learning/welcome-kit`}>Help &amp; Learning Center</Link>
        <p className="ep-module-card-note">{welcomeReceipt?.available
          ? welcomeReceipt.acknowledged ? 'Your receipt is confirmed. Revisit your guide anytime.' : 'Your approved guide is ready. Open it and confirm receipt.'
          : 'Your approved guide and step-by-step instructions.'}</p>
      </section>:null}
      {isAmanda && audience ? <AmandaLearningCenter audience={audience} assignedCourseIds={assignedCourseIds} isAdmin={canAdministerAmandaLearning} /> : null}
      {publishedTraining.length ? (
        <section className="mb-8">
          <h2 className="ep-section-title">Assigned training</h2>
          <div className="ep-module-list">
            {publishedTraining.map((record) => (
              <article key={record.id} className="ep-module-card">
                <p className="ep-module-card-title">{record.title}</p>
                <p className="ep-module-card-note">{record.understanding.summary}</p>
                <div className="mt-4 grid gap-3">
                  {record.outputs
                    .filter((output) => output.publishTargets.some((target) => ['Training Hub', 'Client Portal'].includes(target)))
                    .map((output) => (
                      <details key={`${record.id}-${output.type}`} className="rounded-xl border border-neutral-200 bg-white/70 p-4">
                        <summary className="cursor-pointer text-sm font-black">{output.title}</summary>
                        <pre className="mt-3 whitespace-pre-wrap text-sm leading-6 text-neutral-600">{output.body}</pre>
                      </details>
                    ))}
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}
      <ul className="ep-module-list">
        {LEARNING_LINKS.map((item) => {
          const href = item.href || `/portal/${slug}/resources`;
          return (
            <li key={item.title} className="ep-module-card">
              <Link href={href} className="ep-module-card-title">
                {item.title}
              </Link>
              <p className="ep-module-card-note">{item.note}</p>
            </li>
          );
        })}
        <li className="ep-module-card">
          <p className="ep-module-card-title">Package: {client.packagePurchased}</p>
          <p className="ep-module-card-note">
            Onboarding status: {client.onboardingStatus ?? 'Not Started'} — your advisor will assign
            modules as your build progresses.
          </p>
        </li>
      </ul>
      {!slug.startsWith('amanda-catherine') ? <FinalBrickPanel kind="training" title="training workspace"
        courses={publishedTraining.map(course=>({id:course.id,title:course.title}))} /> : null}
    </PortalSubpage>
  );
}
