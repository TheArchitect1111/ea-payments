import { createHash } from 'node:crypto';
import { queueKey } from '@/lib/ea-storefront/queue-key';
import Workspace from '@/app/ea-storefront/product/Workspace';
import { unpack } from '@/lib/ea-storefront/package';
import Files from '@/app/ea-storefront/product/Files';
import { ClientChecks } from '@/app/factory-preview/client-checks';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { readFactoryPreviewClientDelivery } from '@/lib/factory-preview-client-delivery';
import { FactoryDeliveryArtifact } from '@/lib/factory-preview-delivery-artifact';
import { resolveFactoryPreviewPrincipal } from '@/lib/factory-preview-identity';
import {
  isFactoryPreviewStorageEnabled,
  resolveFactoryWorkflowProjectId,
} from '@/lib/factory-synthetic-project-access.mjs';

export const dynamic = 'force-dynamic';

export default async function FactoryDeliveryPage({
  params,
}: {
  params: Promise<{ slug: string; projectId: string }>;
}) {
  const { slug, projectId } = await params;
  if (!isFactoryPreviewStorageEnabled() || !resolveFactoryWorkflowProjectId(projectId)) notFound();
  const principal = resolveFactoryPreviewPrincipal({ cookies: await cookies() }, undefined, 'client');
  if (!principal) {
    const deliveryPath = `/factory-preview/delivery/${slug}/${projectId}`;
    redirect(`/factory-preview/sign-in?mode=client&next=${encodeURIComponent(deliveryPath)}`);
  }
  if (principal.portalSlug !== slug) notFound();
  const delivery = await readFactoryPreviewClientDelivery(projectId, principal);
  if (!delivery) notFound();
  const artifact = FactoryDeliveryArtifact.parse(JSON.parse(delivery.artifact));

  const workspaceId = createHash('sha256')
    .update(
      JSON.stringify([principal.previewOrganizationId, principal.actor.email, projectId, delivery.sha256]),
    )
    .digest('hex');
  const pack =
    artifact.documents.some((d) => d.key === 'file-0') && artifact.documents.some((d) => d.key === 'welcome')
      ? unpack(artifact.documents)
      : null;
  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      {process.env.VERCEL_ENV === 'preview' &&
        process.env.VERCEL_URL &&
        process.env.VERCEL_DEPLOYMENT_ID &&
        process.env.VERCEL_GIT_COMMIT_SHA &&
        process.env.VERCEL_GIT_COMMIT_REF &&
        [
          'ea/final-launch-evidence-20261213',
          'ea/final-release-preview-20261205',
          'ea/dual-launch-integration-20261215',
        ].includes(process.env.VERCEL_GIT_COMMIT_REF) &&
        ['alpha', 'beta'].some(
          (name) =>
            slug === 'ea-factory-preview-' + name &&
            projectId === 'proj-syn-' + name + '-bricks-20261212-e886edb4',
        ) && (
          <ClientChecks
            origin={'https://' + process.env.VERCEL_URL}
            deployment={process.env.VERCEL_DEPLOYMENT_ID}
            commit={process.env.VERCEL_GIT_COMMIT_SHA}
            branch={process.env.VERCEL_GIT_COMMIT_REF}
          />
        )}
      <h1 className="mb-6 text-3xl font-semibold">{artifact.title}</h1>
      <p className="mb-8 text-sm">
        {artifact.report.sourceCount} delivered {artifact.report.sourceCount === 1 ? 'document' : 'documents'}
      </p>
      {pack ? (
        <>
          <p>{pack.welcome}</p>
          {pack.files.some((f) =>
            [
              'member-tasks.txt',
              'site-copy.txt',
              'process-steps.txt',
              'contact.vcf',
              'campaign-plan.txt',
            ].includes(f.name),
          ) && (
            <Workspace
              files={pack.files}
              slug={slug}
              key={workspaceId}
              deliveryKey={workspaceId}
              queueSecret={
                pack.files.some((f) => f.name === 'process-steps.txt')
                  ? queueKey(
                      principal.previewOrganizationId,
                      principal.actor.email,
                      projectId,
                      delivery.sha256,
                    )
                  : undefined
              }
            />
          )}
          <Files files={pack.files} released />
        </>
      ) : (
        artifact.documents.map((document) => (
          <article key={document.key} className="mb-6 rounded-lg border p-5">
            <h2 className="mb-3 text-xl font-semibold">{document.title}</h2>
            <p className="whitespace-pre-wrap break-words">{document.body}</p>
          </article>
        ))
      )}
    </main>
  );
}
