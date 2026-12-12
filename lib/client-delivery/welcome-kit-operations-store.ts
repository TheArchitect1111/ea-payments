import 'server-only';
import {WELCOME_SUPPORT_REQUEST_TYPE} from './welcome-support-queue.mjs';
import {loadStudioRecordStrict,saveStudioRecordStrict} from '@/lib/creative-studio/persistence';
import {withFactoryProjectClaim} from '@/lib/factory-project-claim';
import {sendAuthEmail} from '@/lib/ea-auth-email';
import {findMembership} from '@/lib/memberships';
import {createContentRequest} from '@/lib/airtable';
import {getOrganizationById} from '@/lib/organizations';
import {loadApprovedWelcomeKit} from './approved-welcome-kit-store';
import {welcomeKitHash} from './approved-welcome-kit.mjs';
import {effectIdentity,runReservedEffect,welcomeEmailCopy,classifySupport} from './welcome-kit-operations.mjs';
import type {PlatformRole} from '@/lib/rbac';
type Scope={organizationId:string;portalSlug:string;role:PlatformRole;email:string};
const enabled=()=>process.env.VERCEL==='1'&&process.env.VERCEL_ENV==='production'&&process.env.EA_WELCOME_KIT_PUBLICATION_ENABLED==='1'&&process.env.EA_WELCOME_KIT_OPERATIONS_ENABLED==='1'&&process.env.EA_FACTORY_PREVIEW_STORAGE!=='1';
export const welcomeKitOperationsEnabled=enabled;
async function verifiedRecipient(s:Scope){
 if(!enabled())throw Error('Welcome Kit operations disabled');
 const [member,org,guide]=await Promise.all([findMembership(s.email,s.organizationId),getOrganizationById(s.organizationId,{fresh:true}),loadApprovedWelcomeKit({organizationId:s.organizationId,portalSlug:s.portalSlug},s.role)]);
 if(!member||member.organizationId!==s.organizationId||member.userEmail!==s.email.trim().toLowerCase()||member.status!=='active'||member.role!==s.role||!org||org.status!=='Active'||org.portalSlug!==s.portalSlug||!org.clientRecordId||!guide)throw Error('Authorized recipient and current guide required');
 return {org,guide};
}
async function reserved(id:ReturnType<typeof effectIdentity>,perform:()=>Promise<{accepted:boolean;reference?:string}>){
 const claim=await withFactoryProjectClaim(id.id,()=>runReservedEffect(id,{
  load:()=>loadStudioRecordStrict('experience',id.id,id.organizationId),
  save:(payload:unknown,expected:unknown)=>saveStudioRecordStrict({recordType:'experience',id:id.id,organizationId:id.organizationId,title:'Welcome Kit operation',payload,expected}),
  perform
 }));
 if(!claim.acquired)return {state:'in-progress'};
 return claim.result;
}
export async function notifyApprovedWelcomeKit(s:Scope){
 if(!enabled())return {state:'disabled'};
 if(!process.env.RESEND_API_KEY||!process.env.RESEND_FROM_EMAIL)return {state:'blocked'};
 const {guide}=await verifiedRecipient(s);
 const contentHash=welcomeKitHash(guide);
 const id=effectIdentity({...s,recipient:s.email,releaseId:guide.release,contentHash,kind:'welcome-email'});
 const copy=welcomeEmailCopy({portalSlug:s.portalSlug,solution:guide.solution});
 return reserved(id,async()=>{
  const current=await verifiedRecipient(s);
  if(welcomeKitHash(current.guide)!==contentHash)return {accepted:false};
  const sent=await sendAuthEmail({to:s.email,...copy});
  return {accepted:sent.ok===true};
 });
}
export async function submitWelcomeKitSupport(s:Scope,input:{version:string;category:string;taskIndex?:number}){
 const {org,guide}=await verifiedRecipient(s);
 const contentHash=welcomeKitHash(guide);
 if(contentHash!==input.version)throw Error('Guide changed');
 const routing=classifySupport(input.category);
 if(input.taskIndex!==undefined&&(!Number.isInteger(input.taskIndex)||input.taskIndex<0||input.taskIndex>=guide.guide.length))throw Error('Unknown approved task');
 const task=input.taskIndex===undefined?'General guide assistance':guide.guide[input.taskIndex].title;
 const id=effectIdentity({...s,recipient:s.email,releaseId:guide.release,contentHash,kind:'support-request',category:input.category,task});
 return reserved(id,async()=>{
  const current=await verifiedRecipient(s);
  if(welcomeKitHash(current.guide)!==contentHash||current.org.clientRecordId!==org.clientRecordId)return {accepted:false};
  const result=await createContentRequest({clientRecordId:org.clientRecordId!,organizationName:org.name,requestType:WELCOME_SUPPORT_REQUEST_TYPE,title:'Welcome Kit support: '+input.category,description:'Client requested assistance with '+task+'.',additionalNotes:'EA support lane: '+routing.lane+'; owner exception review: '+routing.ownerException+'; release: '+guide.release+'; guide version: '+contentHash+'; operation: '+id.id,priority:routing.priority,status:'Pending Review'});
  return {accepted:result.ok===true&&Boolean(result.recordId),reference:result.requestId??result.recordId};
 });
}

/** Called by the authenticated Principal admin review, for the designated contact only. */
export async function readWelcomeKitNotification(s:Scope){
 if(!enabled())return 'disabled';
 try{
  const {guide}=await verifiedRecipient(s);
  const id=effectIdentity({...s,recipient:s.email,releaseId:guide.release,contentHash:welcomeKitHash(guide),kind:'welcome-email'});
  const row=await loadStudioRecordStrict<{id:string;scope:unknown;state:string}>('experience',id.id,id.organizationId);
  if(!row)return 'not-attempted';
  if(row.id!==id.id||welcomeKitHash(row.scope)!==welcomeKitHash(id))return 'blocked';
  return row.state==='accepted'?'provider-accepted':'uncertain';
 }catch{return 'blocked';}
}
