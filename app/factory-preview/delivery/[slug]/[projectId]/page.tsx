import {previewWelcome} from '@/lib/client-delivery/preview-welcome';
import ApprovedGuideHelp from '@/app/portal/[slug]/learning/welcome-kit/ApprovedGuideHelp';
import WelcomeKitReceipt from '@/app/portal/[slug]/learning/welcome-kit/WelcomeKitReceipt';
import {createHash} from 'node:crypto';
import ExperiencePreview from '@/app/preview/experience/[slug]/[pageId]/ExperiencePreview';
import type {Data} from '@measured/puck';
import {buildPrincipalWebsiteDraft} from '@/lib/factory-principal-presentation.mjs';
import s from '@/app/factory-preview/principal-assembly/principal.module.css';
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
  if (!delivery || delivery.status!=='published' || createHash('sha256').update(delivery.artifact).digest('hex')!==delivery.sha256) notFound();
  const parsed=FactoryDeliveryArtifact.safeParse(JSON.parse(delivery.artifact));
  if(!parsed.success||parsed.data.projectId!==projectId||parsed.data.report.tenant!==principal.previewOrganizationId)notFound();
  const artifact=parsed.data;
  if(process.env.VERCEL_ENV==='preview'&&process.env.VERCEL_GIT_COMMIT_REF==='ea/welcome-kit-hosted-cert-20261212'&&projectId.startsWith('proj-syn-welcome-kit-')){
    const kit=await previewWelcome(principal,projectId);
    if(!kit)notFound();
    const endpoint='/factory-preview/delivery/'+slug+'/'+projectId+'/welcome';
    return <main className="mx-auto max-w-3xl px-5 py-8 space-y-6">
      <p>Factory Preview · Fictional training materials</p>
      <h1 className="text-2xl font-semibold">{kit.guide.solution}</h1>
      <p>{kit.guide.outcome}</p><p>Start here — {kit.guide.firstTask}</p>
      <a className="underline" href={endpoint} download>Download user guide (text)</a>
      <WelcomeKitReceipt slug={slug} previewEndpoint={endpoint} version={kit.receipt.version} acknowledged={kit.receipt.acknowledged}/>
      <ApprovedGuideHelp guide={kit.guide.guide} support={kit.guide.support} release={kit.guide.release}/>
      <p>{kit.guide.limitations.join(' ')}</p>
    </main>;
  }
  const solution=artifact.solution;
  const workspaceEnabled=process.env.EA_FACTORY_PRINCIPAL_ASSEMBLY_ENABLED==='1'&&process.env.VERCEL_GIT_COMMIT_REF==='ea/principal-execution-20261207';
  const website=solution?buildPrincipalWebsiteDraft({},solution.website.brand,{headline:solution.website.headline,description:solution.website.description,primaryColor:solution.website.primaryColor,accentColor:solution.website.accentColor,presentation:solution.website.presentation}) as Data:null;
  if(website)for(const block of website.content){if(block.type==='EAHero'||block.type==='EASiteNav'){block.props.ctaHref='#client-workspace';}}

  return (
    <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
      {solution&&website&&<><section aria-label="Approved website design" className={s.previewStage} style={{marginBottom:32}}><div className={s.websiteFrame} data-layout={solution.website.presentation.layout} data-tone={solution.website.presentation.tone} data-density={solution.website.presentation.density}>
       <ExperiencePreview title={solution.website.brand} data={website} footerLabel="Approved fictional website review"/>
      </div></section>
      <section id="client-workspace" className="mb-8 rounded-xl border p-5 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-widest">Protected fictional client delivery</p>
        <h2 className="mt-3 text-3xl font-semibold">{solution.portal.headline}</h2><p className="mt-2">{solution.portal.description}</p>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">{solution.portal.modules.map(m=><article key={m.id} className="rounded-lg border p-4"><h3 className="font-semibold">{m.name}</h3><p className="mt-2 text-sm">{m.id==='dashboard'?'Your approved solution and review documents.':m.id==='update-hub'&&workspaceEnabled?<a href="#client-updates" className="underline">Open review request</a>:'Live module access is not enabled in this fictional delivery.'}</p></article>)}</div>
      </section></>}
      {!solution&&<p className="mb-4 text-sm">This earlier delivery contains review documents only.</p>}
      <h1 className="mb-6 text-3xl font-semibold">{artifact.title}</h1>
      <p className="mb-8 text-sm">{artifact.report.sourceCount} delivered {artifact.report.sourceCount === 1 ? 'document' : 'documents'}</p>
      {artifact.documents.map((document) => (
        <article key={document.key} className="mb-6 rounded-lg border p-5">
          <h2 className="mb-3 text-xl font-semibold">{document.title}</h2>
          <p className="whitespace-pre-wrap break-words">{document.body}</p>
        </article>
      ))}
      {workspaceEnabled&&<div id="client-updates"><ClientWorkspace slug={slug} projectId={projectId} failed={(await searchParams).workspace==='unavailable'}/></div>}
    </main>
  );
}
