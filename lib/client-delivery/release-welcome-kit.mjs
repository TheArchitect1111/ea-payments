import {welcomeKitHash} from './approved-welcome-kit.mjs';
import {createWorkOrder,workOrderToArtifactDraft} from '../factory-work-order.mjs';
import {reportBuilder} from '../factory-builders/report-builder.mjs';
import {wrapBuilderWithExecutionContract} from '../factory-execution-contract.mjs';
import {createArtifact,appendArtifacts} from '../factory-artifact.mjs';

const roles=new Set(['owner','admin','manager','staff','viewer','guest']);
/** A release event is not proof that every workflow works. Only explicit, scoped
 * QA evidence can create a draft; human approval is still mandatory. */
export function generateReleaseWelcomeKits(project,release,at=new Date().toISOString()){
 const scope=release?.payload?.scope,ctx=project?.context,f=project?.fulfillment;
 if(release?.status!=='published'||!scope||!release.payload.admitted?.includes('training')||scope.projectId!==project?.id||ctx?.projectId!==project.id||f?.status!=='verified'||f.projectId!==project.id||f.portal?.organizationId!==scope.organizationId||f.portal.slug!==scope.portalSlug||f.qa?.verified!==true||f.controlPlane?.verified!==true||f.blockers?.length!==0||project.pipelineStatus!=='COMPLETE')return {state:'blocked',reason:'Verified release and training access required',drafts:[],artifacts:ctx?.artifacts||[]};
 const artifacts=ctx.artifacts||[];
 const candidates=artifacts.filter(a=>a.projectId===project.id&&a.kind==='document'&&a.provenance?.capabilityId==='qa'&&a.provenance.sourceType==='welcome_kit_release_evidence'&&a.data?.welcomeKitEvidence);
 if(!candidates.length)return {state:'blocked',reason:'No role-specific release QA evidence recorded',drafts:[],artifacts};
 let next=artifacts;const drafts=[],blocked=[];
 const builder=wrapBuilderWithExecutionContract(reportBuilder);
 for(const source of candidates){
  const evidence=source.data.welcomeKitEvidence;
  if(evidence.releaseId!==release.digest||evidence.projectId!==project.id||evidence.tenantId!==scope.organizationId||!roles.has(evidence.role))continue;
  const role=evidence.role,base='/portal/'+scope.portalSlug;
  try{
   if(!Array.isArray(evidence.tasks)||!evidence.tasks.length||!evidence.tasks.every(t=>typeof t.route==='string'&&(t.route===base||t.route.startsWith(base+'/'))&&t.enabled===true&&t.role===role&&t.releaseId===release.digest))throw Error('Task scope mismatch');
   const id='welcome-kit-'+welcomeKitHash([project.id,release.digest,role,source.id,evidence]).slice(0,24);
   const artifactId='artifact-production-report_pack-'+id;
   if(next.some(a=>a.id===artifactId)){drafts.push(artifactId);continue;}
   const order=createWorkOrder({id,projectId:project.id,type:'report',title:'Welcome kit: '+role,acceptanceCriteria:['Verify release scope, privacy, exact instructions and role permissions'],provenance:{capabilityId:'planning',sourceArtifactIds:[source.id]},payload:{welcomeKitEvidence:evidence}},at);
   const orderArtifact=createArtifact({...workOrderToArtifactDraft(order),projectId:project.id},at);
   const result=builder.build(order,{...ctx,artifacts:[...next,orderArtifact]},at);
   if(!result?.ok||!result.productionArtifact?.data?.welcomeKitDraft)throw Error('Draft generation rejected');
   const append=appendArtifacts(next,[orderArtifact,...result.drafts.map(d=>createArtifact({...d,projectId:project.id},at))],at);
   next=append.artifacts;drafts.push(artifactId);
  }catch{blocked.push(source.id);}
 }
 return {state:blocked.length?'partial':drafts.length?'review_ready':'blocked',reason:blocked.length?'One or more evidence records rejected':drafts.length?'Drafts require independent review':'No current role-specific QA evidence',drafts,artifacts:next};
}
