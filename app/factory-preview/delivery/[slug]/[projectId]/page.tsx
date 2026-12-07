import { cookies } from 'next/headers';
import ClientWorkspace from './ClientWorkspace';
import { notFound, redirect } from 'next/navigation';
import { readFactoryPreviewClientDelivery } from '@/lib/factory-preview-client-delivery';
import { FactoryDeliveryArtifact } from '@/lib/factory-preview-delivery-artifact';
import { resolveFactoryPreviewPrincipal } from '@/lib/factory-preview-identity';
import { isFactoryPreviewStorageEnabled, resolveFactoryWorkflowProjectId } from '@/lib/factory-synthetic-project-access.mjs';

export const dynamic = 'force-dynamic';

export default async function FactoryDeliveryPage({ params,searchParams }: {
  params: Promise<{ slug: string; projectId: string }>;
  searchParams:Promise<{workspace?:string}>;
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

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-6 text-3xl font-semibold">{artifact.title}</h1>
      <p className="mb-8 text-sm">{artifact.report.sourceCount} delivered {artifact.report.sourceCount === 1 ? 'document' : 'documents'}</p>
      {artifact.documents.map((document) => (
        <article key={document.key} className="mb-6 rounded-lg border p-5">
          <h2 className="mb-3 text-xl font-semibold">{document.title}</h2>
          <p className="whitespace-pre-wrap break-words">{document.body}</p>
        </article>
      ))}
      {process.env.EA_FACTORY_PRINCIPAL_ASSEMBLY_ENABLED==='1'&&process.env.VERCEL_GIT_COMMIT_REF==='ea/principal-execution-20261207'&&<ClientWorkspace slug={slug} projectId={projectId} failed={(await searchParams).workspace==='unavailable'}/>}
    </main>
  );
}
