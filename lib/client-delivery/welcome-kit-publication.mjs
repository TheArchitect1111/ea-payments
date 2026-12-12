import {welcomeKitHash,selectApprovedWelcomeKit,welcomeKitRecordId} from './approved-welcome-kit.mjs';
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const actor=v=>{if(typeof v!=='string'||!/^\S+@\S+\.\S+$/.test(v.trim())||v.length>254)throw Error('Authenticated reviewer required');return v.trim().toLowerCase();};
const allowedRoles=new Set(['owner','admin','manager','staff','viewer','guest']);
export const reviewRecordId=(tenant,role,projectId,contentHash)=>{
  if(!hash(contentHash))throw Error('Exact content hash required');
  return 'welcome-kit-review-'+welcomeKitHash([welcomeKitRecordId(tenant,role),projectId,contentHash]);
};
export function prepareKitReview({project,release,tenant,role,artifactId,contentHash,preparedBy}) {
  if(!allowedRoles.has(role)||!hash(contentHash)||!hash(release?.digest)||release.status!=='published'||release.payload?.scope?.organizationId!==tenant.organizationId||release.payload.scope.portalSlug!==tenant.portalSlug||release.payload.scope.projectId!==project?.id)throw Error('Published principal release scope required');
  const f=project.fulfillment;
  if(project.pipelineStatus!=='COMPLETE'||f?.status!=='verified'||f.projectId!==project.id||f.portal?.organizationId!==tenant.organizationId||f.portal.slug!==tenant.portalSlug||f.portal.accessProvisioned!==true||f.qa?.verified!==true||f.controlPlane?.verified!==true||f.blockers?.length!==0)throw Error('Verified project fulfillment required');
  if(project.context?.projectId!==project.id)throw Error('Project context mismatch');
  const artifacts=project.context.artifacts||[];
  const a=artifacts.find(a=>a.id===artifactId&&a.projectId===project.id&&a.kind==='report_pack'&&a.providerId==='report-builder');
  const kit=a?.data?.welcomeKitDraft;
  if(!kit||kit.projectId!==project.id||kit.tenantId!==tenant.organizationId||kit.role!==role||kit.releaseId!==release.digest||kit.contentHash!==contentHash||kit.status!=='draft'||kit.publicationAllowed!==false)throw Error('Exact release-bound draft required');
  const {contentHash:_,status,publicationAllowed,...body}=kit;
  if(welcomeKitHash(body)!==contentHash)throw Error('Draft content changed');
  const gateIds=artifacts.filter(x=>x.projectId===project.id&&x.kind==='review_gate'&&x.data?.reviewGate?.gateId==='welcome-kit-client-approval'&&x.data.reviewGate.provenance?.sourceArtifactIds?.includes(artifactId)&&x.data.reviewGate.provenance?.notes==='Draft hash: '+contentHash).map(x=>x.data.reviewGate.id);
  if(!gateIds.length)throw Error('Factory welcome kit review gate required');
  return {version:1,...tenant,projectId:project.id,currentReleaseId:release.digest,role,artifactId,kit,preparedBy:actor(preparedBy),state:'prepared'};
}
export function approveKitReview(review,{reviewer,contentHash,reviewed,approvedAt}) {
  const email=actor(reviewer);
  if(review.state!=='prepared'||email===review.preparedBy||reviewed!==true||contentHash!==review.kit.contentHash||!Number.isFinite(Date.parse(approvedAt)))throw Error('Independent review of exact content required');
  const approval={status:'approved',reviewId:reviewRecordId(review,review.role,review.projectId,contentHash),reviewerId:welcomeKitHash(email),approvedAt,projectId:review.projectId,releaseId:review.currentReleaseId,role:review.role,contentHash};
  const published={...review,state:'published',approval};
  if(!selectApprovedWelcomeKit(published,review,review.role))throw Error('Approved client projection invalid');
  return published;
}
export function validateKitPublication(record,current,tenant,role){
  if(!selectApprovedWelcomeKit(record,tenant,role)||current&&current.projectId!==record.projectId)throw Error('Existing unrelated delivery preserved');
  return record;
}
