import Link from 'next/link';
import {notFound} from 'next/navigation';
import {requirePortalModule} from '@/lib/modules/portal-modules';
import {PortalSubpage} from '@/app/portal/components/PortalSubpage';
import {loadApprovedWelcomeKit} from '@/lib/client-delivery/approved-welcome-kit-store';

import {readWelcomeKitReceipt} from '@/lib/client-delivery/welcome-kit-acknowledgment-store';
import WelcomeKitReceipt from './WelcomeKitReceipt';
import ApprovedGuideHelp from './ApprovedGuideHelp';
import WelcomeKitSupport from './WelcomeKitSupport';
import {welcomeKitOperationsEnabled} from '@/lib/client-delivery/welcome-kit-operations-store';

export const dynamic='force-dynamic';
export default async function WelcomeKitPage({params}:{params:Promise<{slug:string}>}) {
  const {slug}=await params;
  const {session,access}=await requirePortalModule(slug,'training');
  if(!session.orgId||!session.role)notFound();
  const kit=await loadApprovedWelcomeKit({organizationId:session.orgId,portalSlug:slug},session.role);
  const receipt=kit&&session.email?await readWelcomeKitReceipt({tenant:{organizationId:session.orgId,portalSlug:slug},role:session.role,email:session.email},kit).catch(()=>null):null;
  return <PortalSubpage slug={slug} active="learning" kicker="Welcome kit" title="Help & Learning Center"
    lede="Your approved, role-specific guide to getting started and using your solution.">
    {!kit?<p role="status">Your approved welcome kit is not available yet. Please contact your EA advisor.</p>:<>
      <section className="ep-module-card">
        <h2 className="ep-section-title">{kit.solution}</h2><p>{kit.outcome}</p>
        <p>Start here: {kit.firstTask}</p><p>Release: {kit.release}</p>
        <Link className="ep-module-card-title" href={`/portal/${slug}/learning/welcome-kit/download`}>Download user guide (text)</Link>
      </section>
      {receipt?.available?<WelcomeKitReceipt key={receipt.version} slug={slug} version={receipt.version} acknowledged={receipt.acknowledged}/>:<p>Receipt confirmation is currently unavailable.</p>}
      <h2 className="ep-section-title">Quick start</h2>
      <ol className="ep-module-list">{kit.quickStart.map((task,i)=><li key={i}><Link href={task.route}>{task.title}</Link></li>)}</ol>
      <ApprovedGuideHelp key={receipt?.version??kit.release+kit.approvedAt} guide={kit.guide} support={kit.support} release={kit.release} supportHref={access.enabledCapabilities.some(c=>c.moduleId==='ask')?`/portal/${slug}/ask`:undefined}/>
      {receipt?.available&&welcomeKitOperationsEnabled()&&access.enabledModuleIds.has('update-hub')?<WelcomeKitSupport key={receipt.version} slug={slug} version={receipt.version} tasks={kit.guide.map(t=>t.title)}/>:null}
      <section className="ep-module-card"><h2 className="ep-section-title">Support</h2><p>{kit.support}</p>
      {kit.limitations.length?<><h3>Known limitations</h3><ul>{kit.limitations.map((item,i)=><li key={i}>{item}</li>)}</ul></>:null}</section>
    </>}
  </PortalSubpage>;
}
