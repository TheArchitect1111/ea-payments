import 'server-only';
import {notifyApprovedWelcomeKit,readWelcomeKitNotification} from './welcome-kit-operations-store';
import {loadApprovedWelcomeKit} from './approved-welcome-kit-store';
import {readWelcomeKitReceipt} from './welcome-kit-acknowledgment-store';
import {PLATFORM_ROLES,type PlatformRole} from '@/lib/rbac';
import {requireCompleteWelcomeKit} from './welcome-kit-coverage-store';
import {resolveLivePrincipalContext} from '@/lib/ea-principal-live';
import {checkedLiveRecord,liveRecordId,liveDigest,type LiveRecord} from '@/lib/ea-principal-live-policy';
import {loadStudioRecordStrict,saveStudioRecordStrict} from '@/lib/creative-studio/persistence';
import {withFactoryProjectClaim} from '@/lib/factory-project-claim';
import {getControlPlaneReleaseState} from '@/lib/control-plane-bridge';
import {findMembership} from '@/lib/memberships';
import {prepareKitReview,approveKitReview,validateKitPublication,reviewRecordId} from './welcome-kit-publication.mjs';
import {welcomeKitRecordId,welcomeKitHash} from './approved-welcome-kit.mjs';

export type KitRequest={organizationId:string;projectId:string;role:string;artifactId:string;contentHash:string;action:'prepare'|'approve';reviewed?:boolean};
type KitRecord=Record<string,any>;
export const welcomeKitPublicationEnabled=()=>process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='production'&&process.env.EA_WELCOME_KIT_PUBLICATION_ENABLED==='1'&&process.env.EA_FACTORY_PREVIEW_STORAGE!=='1';

export async function executeWelcomeKitPublication(input:KitRequest,email:string){
  if(!welcomeKitPublicationEnabled())throw Error('Welcome kit publication disabled');
  const scope={organizationId:input.organizationId,projectId:input.projectId};
  const claim=await withFactoryProjectClaim('principal-live-tenant-'+liveDigest(scope.organizationId),async()=>withFactoryProjectClaim('principal-live-project-'+liveDigest(scope.projectId),async()=>{
    const c=await resolveLivePrincipalContext(scope,email);
    const tenant={organizationId:c.scope.organizationId,portalSlug:c.scope.portalSlug};
    const raw=await loadStudioRecordStrict<LiveRecord>('media',liveRecordId(c.scope),tenant.organizationId);
    if(!raw)throw Error('Published release required');
    const release=checkedLiveRecord(raw,c.scope);
    const control=await getControlPlaneReleaseState(c.project.client);
    if(!control.ok||!control.ready)throw Error('Control Plane release gates not ready');
    if(!release.payload.admitted.includes('training'))throw Error('Training Hub entitlement required');
    const id=reviewRecordId(tenant,input.role,c.project.id,input.contentHash);
    const pointer=welcomeKitRecordId(tenant,input.role);
    const prior=await loadStudioRecordStrict<KitRecord>('experience',id,tenant.organizationId);
    const exact=prepareKitReview({project:c.project,release,tenant,role:input.role,artifactId:input.artifactId,contentHash:input.contentHash,preparedBy:prior?.preparedBy??c.actor});
    await requireCompleteWelcomeKit({project:c.project,release,role:input.role,kit:exact.kit,...tenant,packagePurchased:c.client.packagePurchased,commerceOfferId:c.client.commerceOfferId});
    if(prior&&welcomeKitHash(exact)!==welcomeKitHash({...prior,state:'prepared',approval:undefined}))throw Error('Prepared review changed');
    const save=async(key:string,payload:KitRecord,expected:KitRecord|null)=>saveStudioRecordStrict({recordType:'experience',id:key,organizationId:tenant.organizationId,title:'Welcome kit delivery review',payload,expected});
    if(input.action==='prepare'){
      if(!prior)await save(id,exact,null);
      return {state:prior?.state??'prepared',reviewId:id,contentHash:exact.kit.contentHash,releaseId:release.digest,role:input.role,guide:exact.kit};
    }
    if(!prior)throw Error('Prepared review required');
    if(prior.state==='published'&&(prior.approval?.reviewerId!==welcomeKitHash(c.actor)||input.reviewed!==true))throw Error('Original reviewer required for replay');
    const candidate=prior.state==='published'?prior:approveKitReview(prior,{reviewer:c.actor,reviewed:input.reviewed,contentHash:input.contentHash,approvedAt:new Date().toISOString()});
    const reviewer=await findMembership(c.actor,tenant.organizationId);
    if(!reviewer||reviewer.organizationId!==tenant.organizationId||reviewer.status!=='active'||reviewer.userEmail.toLowerCase()!==c.actor||!['admin','owner'].includes(reviewer.role))throw Error('Reviewer authority revoked');
    const current=await loadStudioRecordStrict<KitRecord>('experience',pointer,tenant.organizationId);
    validateKitPublication(candidate,current,tenant,input.role);
    // Immutable reviewed copy first, then current pointer under the same tenant/project claim.
    if(prior.state!=='published')await save(id,candidate,prior);
    if(welcomeKitHash(current)!==welcomeKitHash(candidate)){
      if(current&&Date.parse(current.approval?.approvedAt)>=Date.parse(candidate.approval.approvedAt))throw Error('Newer approved guide preserved');
      await save(pointer,candidate,current);
    }
    // Notify only the designated client contact when the approved guide is for that contact's actual role.
    let notificationState='not-applicable';
    try{
      const recipient=await findMembership(c.client.email,tenant.organizationId);
      if(recipient?.status==='active'&&recipient.role===input.role&&PLATFORM_ROLES.includes(input.role as PlatformRole)){
        const notice=await notifyApprovedWelcomeKit({...tenant,role:recipient.role,email:c.client.email.trim().toLowerCase()});
        notificationState=notice.state;
      }
    }catch{notificationState='blocked';}
    return {state:'published',reviewId:id,contentHash:input.contentHash,releaseId:release.digest,role:input.role,notificationState,notificationSent:notificationState==='accepted'};
  }));
  if(!claim.acquired||!claim.result.acquired)throw Error('Tenant or project operation running');
  return claim.result.result;
}

/** List only actual drafts from the authoritative released project, never caller-supplied kit content. */
export async function listWelcomeKitReviews(scope:{organizationId:string;projectId:string},email:string){
  if(!welcomeKitPublicationEnabled())throw Error('Welcome kit publication disabled');
  const c=await resolveLivePrincipalContext(scope,email);
  const tenant={organizationId:c.scope.organizationId,portalSlug:c.scope.portalSlug};
  const raw=await loadStudioRecordStrict<LiveRecord>('media',liveRecordId(c.scope),tenant.organizationId);
  if(!raw)throw Error('Published release required');
  const release=checkedLiveRecord(raw,c.scope);
  const control=await getControlPlaneReleaseState(c.project.client);
  if(!control.ok||!control.ready||release.status!=='published'||!release.payload.admitted.includes('training'))throw Error('Release gates not ready');
  const results=[];
  for(const artifact of c.project.context?.artifacts??[]){
    if(artifact.kind!=='report_pack'||artifact.providerId!=='report-builder')continue;
    const draft=artifact.data.welcomeKitDraft as {role?:string;contentHash?:string}|undefined;
    if(!draft?.role||!draft.contentHash)continue;
    try{
      const item=prepareKitReview({project:c.project,release,tenant,role:draft.role,artifactId:artifact.id,contentHash:draft.contentHash,preparedBy:c.actor});
      await requireCompleteWelcomeKit({project:c.project,release,role:draft.role,kit:item.kit,...tenant,packagePurchased:c.client.packagePurchased,commerceOfferId:c.client.commerceOfferId});
      const id=reviewRecordId(tenant,draft.role,c.project.id,draft.contentHash);
      const prior=await loadStudioRecordStrict<KitRecord>('experience',id,tenant.organizationId);
      if(prior&&welcomeKitHash({...prior,state:'prepared',approval:undefined})!==welcomeKitHash({...item,preparedBy:prior.preparedBy}))throw Error('Review changed');
      let notification='not-applicable',receipt='not-applicable';
      if(prior?.state==='published'){
        const member=await findMembership(c.client.email,tenant.organizationId);
        if(member?.status==='active'&&member.role===draft.role){
          const guide=await loadApprovedWelcomeKit(tenant,member.role);
          const current=await loadStudioRecordStrict<KitRecord>('experience',welcomeKitRecordId(tenant,member.role),tenant.organizationId);
          if(guide&&current?.kit?.contentHash===draft.contentHash){
            const email=c.client.email.trim().toLowerCase();
            notification=await readWelcomeKitNotification({...tenant,role:member.role,email});
            const status=await readWelcomeKitReceipt({tenant,role:member.role,email},guide);
            receipt=status.available?(status.acknowledged?'acknowledged':'awaiting-acknowledgment'):'unavailable';
          }else{notification='superseded-or-unavailable';receipt='superseded-or-unavailable';}
        }
      }
      results.push({artifactId:artifact.id,role:draft.role,contentHash:draft.contentHash,state:prior?.state??'unprepared',mayApprove:prior?.state==='prepared'&&prior.preparedBy!==c.actor,guide:item.kit,notification,receipt});
    }catch{continue;}
  }
  return {releaseId:release.digest,items:results};
}
