import 'server-only';
import {loadStudioRecordStrict,saveStudioRecordStrict} from '@/lib/creative-studio/persistence';
import {withFactoryProjectClaim} from '@/lib/factory-project-claim';
import type {BrickTenant} from '@/lib/bricks/durable';
import type {PlatformRole} from '@/lib/rbac';
import {loadApprovedWelcomeKit,type ApprovedWelcomeKit} from './approved-welcome-kit-store';
import {acknowledgmentIdentity,validateAcknowledgment,createAcknowledgment} from './welcome-kit-acknowledgment.mjs';
type Recipient={tenant:BrickTenant;role:PlatformRole;email:string};

export async function readWelcomeKitReceipt(c:Recipient,guide:ApprovedWelcomeKit){
 const identity=acknowledgmentIdentity(c.tenant,c.role,c.email,guide);
 try{
  const row=await loadStudioRecordStrict<Record<string,unknown>>('experience',identity.id,c.tenant.organizationId);
  if(row&&!validateAcknowledgment(row,identity))throw Error('Receipt mismatch');
  return {available:true,version:identity.guideVersion,acknowledged:Boolean(row)};
 }catch{return {available:false,version:identity.guideVersion,acknowledged:false};}
}
export async function acknowledgeWelcomeKit(c:Recipient,expectedVersion:string){
 const guide=await loadApprovedWelcomeKit(c.tenant,c.role);
 if(!guide)throw Error('Approved guide unavailable');
 const identity=acknowledgmentIdentity(c.tenant,c.role,c.email,guide);
 const claim=await withFactoryProjectClaim(identity.id,async()=>{
  const current=await loadApprovedWelcomeKit(c.tenant,c.role);
  if(!current)throw Error('Approved guide unavailable');
  const exact=acknowledgmentIdentity(c.tenant,c.role,c.email,current);
  if(exact.id!==identity.id||exact.guideVersion!==expectedVersion)throw Error('Guide changed');
  const prior=await loadStudioRecordStrict<Record<string,unknown>>('experience',exact.id,c.tenant.organizationId);
  if(prior){
   if(!validateAcknowledgment(prior,exact))throw Error('Receipt mismatch');
   return;
  }
  const receipt=createAcknowledgment(exact,expectedVersion,new Date().toISOString());
  await saveStudioRecordStrict({recordType:'experience',id:exact.id,organizationId:c.tenant.organizationId,title:'Welcome kit receipt',payload:receipt,expected:null});
 });
 if(!claim.acquired)throw Error('Acknowledgment in progress');
}
