import Link from 'next/link';
import {notFound} from 'next/navigation';
import {requirePortalModule} from '@/lib/modules/portal-modules';
import {PortalSubpage} from '@/app/portal/components/PortalSubpage';
import {loadApprovedWelcomeKit} from '@/lib/client-delivery/approved-welcome-kit-store';

import {readWelcomeKitReceipt} from '@/lib/client-delivery/welcome-kit-acknowledgment-store';
import WelcomeKitReceipt from './WelcomeKitReceipt';

export const dynamic='force-dynamic';
export default async function WelcomeKitPage({params}:{params:Promise<{slug:string}>}) {
  const {slug}=await params;
  const {session}=await requirePortalModule(slug,'training');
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
      <h2 className="ep-section-title">User guide & practice</h2>
      <div className="ep-module-list">{kit.guide.map((task,i)=><details className="ep-module-card" key={i}>
        <summary className="ep-module-card-title">{task.title}</summary>
        <Link href={task.route}>Open task</Link><ol style={{listStyle:'decimal',paddingLeft:'1.5rem'}}>{task.steps.map((step,j)=><li key={j}>{step}</li>)}</ol>
        <p>Expected result: {task.expected}</p>
      </details>)}</div>
      <section className="ep-module-card"><h2 className="ep-section-title">Support</h2><p>{kit.support}</p>
      {kit.limitations.length?<><h3>Known limitations</h3><ul>{kit.limitations.map((item,i)=><li key={i}>{item}</li>)}</ul></>:null}</section>
    </>}
  </PortalSubpage>;
}
