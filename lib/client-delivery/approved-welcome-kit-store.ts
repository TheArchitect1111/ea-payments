import 'server-only';
import {requireCompleteWelcomeKit} from './welcome-kit-coverage-store';
import {getOrganizationById} from '@/lib/organizations';
import {getClientByRecordId} from '@/lib/airtable';
import {loadStudioRecordStrict} from '@/lib/creative-studio/persistence';
import type {BrickTenant} from '@/lib/bricks/durable';
import type {PlatformRole} from '@/lib/rbac';
import type {FactoryProject} from '@/lib/factory-project-store';
import {checkedLiveRecord,liveRecordId,type LiveRecord} from '@/lib/ea-principal-live-policy';
import {welcomeKitRecordId,selectApprovedWelcomeKit,welcomeKitHash} from './approved-welcome-kit.mjs';
import {reviewRecordId} from './welcome-kit-publication.mjs';

type GuideTask={title:string;route:string;steps:string[];expected:string};
export type ApprovedWelcomeKit={solution:string;outcome:string;firstTask:string;support:string;release:string;approvedAt:string;quickStart:GuideTask[];guide:GuideTask[];limitations:string[]};

/** Private publication pointer is never sufficient by itself: read back the independent
 * review, authoritative project and published Principal release on each access. */
export async function loadApprovedWelcomeKit(tenant:BrickTenant,role:PlatformRole):Promise<ApprovedWelcomeKit|null> {
  if(process.env.VERCEL_ENV!=='production'||process.env.EA_WELCOME_KIT_PUBLICATION_ENABLED!=='1'||process.env.EA_FACTORY_PREVIEW_STORAGE==='1')return null;
  try {
    const record=await loadStudioRecordStrict<Record<string,any>>('experience',welcomeKitRecordId(tenant,role),tenant.organizationId);
    const view=selectApprovedWelcomeKit(record,tenant,role) as ApprovedWelcomeKit|null;
    if(!record||!view)return null;
    const history=await loadStudioRecordStrict<Record<string,any>>('experience',reviewRecordId(tenant,role,record.projectId,record.kit.contentHash),tenant.organizationId);
    if(!history||welcomeKitHash(history)!==welcomeKitHash(record))return null;
    const project=await loadStudioRecordStrict<FactoryProject>('media','factory-project-'+record.projectId,'ea-factory');
    if(!project||project.id!==record.projectId||project.pipelineStatus!=='COMPLETE'||project.fulfillment?.status!=='verified'||project.fulfillment.portal.organizationId!==tenant.organizationId||project.fulfillment.portal.slug!==tenant.portalSlug||!project.launchId)return null;
    const raw=await loadStudioRecordStrict<LiveRecord>('media',liveRecordId({organizationId:tenant.organizationId,projectId:project.id}),tenant.organizationId);
    if(!raw)return null;
    const release=checkedLiveRecord(raw,{...tenant,projectId:project.id,clientRecordId:raw.payload.scope.clientRecordId,launchId:project.launchId});
    if(release.status!=='published'||release.digest!==record.currentReleaseId||!release.payload.admitted.includes('training'))return null;
    const org=await getOrganizationById(tenant.organizationId,{fresh:true});
    if(!org||org.status!=='Active'||org.portalSlug!==tenant.portalSlug||!org.clientRecordId||org.clientRecordId!==release.payload.scope.clientRecordId)return null;
    const client=await getClientByRecordId(org.clientRecordId);
    if(!client||client.portalAccessStatus!=='Active'||client.portalSlug!==tenant.portalSlug)return null;
    await requireCompleteWelcomeKit({project,release,role,kit:record.kit,...tenant,packagePurchased:client.packagePurchased,commerceOfferId:client.commerceOfferId});
    return view;
  } catch { return null; }
}
