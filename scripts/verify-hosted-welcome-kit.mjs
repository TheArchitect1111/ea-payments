import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createFactoryPreviewSupabaseStore,FACTORY_PREVIEW_PROJECT_REF} from '../lib/factory-preview-supabase-store.mjs';
import {generateReleaseWelcomeKits} from '../lib/client-delivery/release-welcome-kit.mjs';
import {prepareKitReview,approveKitReview} from '../lib/client-delivery/welcome-kit-publication.mjs';
import {selectApprovedWelcomeKit,welcomeKitPlainText,welcomeKitHash} from '../lib/client-delivery/approved-welcome-kit.mjs';
import {acknowledgmentIdentity,createAcknowledgment,validateAcknowledgment} from '../lib/client-delivery/welcome-kit-acknowledgment.mjs';

const hash=s=>createHash('sha256').update(s).digest('hex');
const cases=['alpha','beta'].map(name=>({name,organizationId:'org_preview_ea-factory-'+name,portalSlug:'ea-factory-preview-'+name,projectId:'proj-syn-welcome-kit-'+name+'-20261212'}));
const required=['EA_FACTORY_PREVIEW_DATABASE_URL','EA_FACTORY_PREVIEW_CONTEXT_SECRET','EA_FACTORY_PREVIEW_DATABASE_CA_PEM'];
if(process.env.VERCEL_ENV!=='preview'||process.env.EA_FACTORY_PREVIEW_STORAGE!=='1'||required.some(k=>!process.env[k]?.trim()))throw Error('Explicit restricted Preview configuration required; no operation performed');
const at='2026-12-12T00:00:00.000Z';
const actor=(f,kind)=>({organizationId:f.organizationId,actor:{email:kind==='viewer'?'principal-acceptance-'+f.name+'@ea.invalid':'stage4-'+kind+'-'+f.name+'@ea.invalid',role:kind==='viewer'?'viewer':'admin'}});
const store=createFactoryPreviewSupabaseStore();
let phase='initialization',checks=0;
const check=(ok,message)=>{assert.ok(ok,message);checks++;};
try{
 const boundary=await store.ready();
 check(boundary.projectRef===FACTORY_PREVIEW_PROJECT_REF&&boundary.ayfPrivateAccess===false,'Restricted database boundary');
 for(const f of cases){
  phase=f.name+' fixture';
  const builder=actor(f,'builder'),reviewer=actor(f,'quality'),viewer=actor(f,'viewer');
  const other=cases.find(x=>x.name!==f.name);
  const tenant={organizationId:f.organizationId,portalSlug:f.portalSlug};
  const releaseId=hash('fictional-welcome-kit-release:'+f.projectId);
  const sourceId='artifact-welcome-qa-'+f.name;
  const evidence={projectId:f.projectId,tenantId:f.organizationId,releaseId,role:'viewer',solution:'Fictional '+f.name+' welcome rehearsal',outcome:'Practice opening your workspace',support:'Fictional support only',scopeEvidenceIds:[sourceId],supportEvidenceIds:[sourceId],tasks:[{enabled:true,role:'viewer',releaseId,title:'Open your fictional workspace',route:'/portal/'+f.portalSlug,steps:['Select Dashboard.'],expected:'The fictional workspace opens.',evidenceIds:[sourceId]}],limitations:['Synthetic test only; no live functionality is certified.']};
  const source={id:sourceId,projectId:f.projectId,kind:'document',providerId:'qa-fixture',provenance:{capabilityId:'qa',sourceType:'welcome_kit_release_evidence',collectedAt:at},data:{welcomeKitEvidence:evidence}};
  const release={status:'published',digest:releaseId,payload:{scope:{...tenant,projectId:f.projectId},admitted:['training','dashboard']}};
  const project={id:f.projectId,pipelineStatus:'COMPLETE',fulfillment:{projectId:f.projectId,status:'verified',portal:{...tenant,slug:f.portalSlug,accessProvisioned:true},qa:{verified:true},controlPlane:{verified:true},blockers:[]},context:{projectId:f.projectId,artifacts:[source]}};
  const generated=generateReleaseWelcomeKits(project,release,at);
  check(generated.state==='review_ready'&&generated.drafts.length===1,'Draft generated from synthetic evidence');
  const artifact=generated.artifacts.find(x=>x.id===generated.drafts[0]);
  const contentHash=artifact.data.welcomeKitDraft.contentHash;
  const review=prepareKitReview({project:{...project,context:{...project.context,artifacts:generated.artifacts}},release,tenant,role:'viewer',artifactId:artifact.id,contentHash,preparedBy:builder.actor.email});
  check(selectApprovedWelcomeKit(review,tenant,'viewer')===null,'Draft unavailable');
  const approved=approveKitReview(review,{reviewer:reviewer.actor.email,contentHash,reviewed:true,approvedAt:at});
  const guide=selectApprovedWelcomeKit(approved,tenant,'viewer');
  check(!!guide,'Approved projection');
  const serialized=JSON.stringify({version:1,projectId:f.projectId,title:'Fictional Welcome Kit',documents:[{key:'welcome-kit',title:guide.solution,body:welcomeKitPlainText(guide),visibility:'member'}],report:{source:'documents',tenant:f.organizationId,sourceCount:1,sourceKeys:['welcome-kit']}});
  const sha256=hash(serialized);
  let stored=await store.getProject(f.projectId,builder);
  if(!stored)stored=await store.createProject({...builder,projectId:f.projectId,portalSlug:f.portalSlug,state:{synthetic:true,welcomeRehearsal:true}});
  check(stored.state.synthetic===true&&stored.state.welcomeRehearsal===true&&stored.portalSlug===f.portalSlug,'Dedicated fictional project');
  phase=f.name+' durable prepare';
  const prepared=await store.changeDelivery(f.projectId,builder,{action:'prepare',artifact:serialized});
  check(prepared.sha256===sha256&&['awaiting-approval','approved','published'].includes(prepared.status),'Durable exact-byte preparation');
  if(prepared.status==='awaiting-approval'){
   check(await store.readDelivery(f.projectId,f.portalSlug,viewer)===null,'Unapproved read denied');
   check((await store.changeDelivery(f.projectId,builder,{action:'approve',sha256})).error==='independent-approval-required','Self-approval denied');
   check((await store.changeDelivery(f.projectId,builder,{action:'publish',sha256})).error==='approval-required','Premature publication denied');
   check((await store.changeDelivery(f.projectId,reviewer,{action:'approve',sha256:'0'.repeat(64)})).error==='digest-mismatch','Wrong digest denied');
   check((await store.changeDelivery(f.projectId,reviewer,{action:'approve',sha256})).status==='approved','Independent synthetic approval');
  } else console.log(f.name+': existing review replay; initial denial checks not rerun');
  phase=f.name+' publish and read';
  check((await store.changeDelivery(f.projectId,reviewer,{action:'publish',sha256})).status==='published','Published');
  const delivery=await store.readDelivery(f.projectId,f.portalSlug,viewer);
  check(delivery?.sha256===sha256&&delivery?.artifact===serialized,'Exact published readback');
  check(await store.readDelivery(f.projectId,f.portalSlug,actor(other,'viewer'))===null,'Foreign tenant denied');
  check(await store.readDelivery(f.projectId,other.portalSlug,viewer)===null,'Foreign slug denied');
  phase=f.name+' durable receipt';
  const identity=acknowledgmentIdentity(tenant,'viewer',viewer.actor.email,guide);
  const run=async(t,prior,submit)=>{
   assert.deepEqual(t,tenant);
   assert.ok(Object.keys(prior).every(k=>k===identity.id));
   const previous=prior[identity.id];
   if(previous)assert.ok(validateAcknowledgment(previous,identity));
   const row=previous??(submit?createAcknowledgment(identity,identity.guideVersion,at):null);
   return {records:row?{[identity.id]:row}:{},receipt:row?{state:row.state,guideVersion:row.guideVersion}:null};
  };
  const first=await store.clientWorkspace(f.projectId,f.portalSlug,viewer,true,run);
  check(first?.receipt?.state==='acknowledged'&&first.receipt.guideVersion===identity.guideVersion,'Durable exact-version receipt');
  check(welcomeKitHash(await store.clientWorkspace(f.projectId,f.portalSlug,viewer,false,run))===welcomeKitHash(first),'Receipt readback');
  const replays=await Promise.all([store.clientWorkspace(f.projectId,f.portalSlug,viewer,true,run),store.clientWorkspace(f.projectId,f.portalSlug,viewer,true,run)]);
  check(replays.every(r=>welcomeKitHash(r)===welcomeKitHash(first)),'Concurrent receipt replay');
  check(await store.clientWorkspace(f.projectId,f.portalSlug,actor(other,'viewer'),true,run)===null,'Foreign receipt write denied');
  console.log('HOSTED WELCOME KIT FIXTURE PASS: '+f.name);
 }
 console.log('HOSTED PREVIEW WELCOME KIT STORAGE PASS: '+checks+' checks; synthetic server-side actors only. Browser MFA, live publisher and real-client delivery NOT certified.');
}catch(e){console.error('HOSTED WELCOME KIT BLOCKED: '+phase+' ('+(e?.name??'Error')+')');process.exitCode=1;}
finally{await store.close();}
