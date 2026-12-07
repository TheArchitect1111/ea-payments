import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createFactoryPreviewSupabaseStore} from '../lib/factory-preview-supabase-store.mjs';
import {runPrincipalHandoff} from '../lib/ea-principal-handoff';
import {FactoryDeliveryArtifact,buildFactorySolutionSnapshot} from '../lib/factory-preview-delivery-artifact';
import {FACTORY_PREVIEW_CERTIFICATION_TENANTS as tenants} from '../lib/factory-preview-certification-tenants';
import {MODULE_IDS,CHASSIS_STANDARD_MODULE_IDS,getModuleDefinition,moduleHref} from '../lib/modules/registry';
import {runClientWorkspace} from '../lib/ea-client-workspace';
import {scopedClientWorkspace} from '../lib/ea-preview-workspace-actor';
import {evaluatePrincipalSupervision} from '../lib/ea-principal-supervision.mjs';
if(process.env.VERCEL!=='1'||process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='ea/principal-execution-20261207'||process.env.EA_FACTORY_PREVIEW_STORAGE!=='1')throw Error('Isolated Preview only');
const cases=[
 {name:'alpha',sourceOrg:'org_preview_ea-factory-synthetic',sourceId:'proj-syn-stage2-horizon-20261207',sourceActor:'principal-handoff-fixture@ea.invalid',sourceSha:'e611ebe3070750f7801858d114094e660dcf9cc97183e32aa5b133f4daddbf7f',id:'proj-syn-stage4-horizon-20261207'},
 {name:'beta',sourceOrg:'org_preview_ea-factory-stage2-fixture',sourceId:'proj-syn-stage2-harbor-20261207',sourceActor:'stage2-assembly-fixture@ea.invalid',sourceSha:'fb134f3481e5b6f3c51621bbe036c3a7949a945ed9eeab2a95b9dcf54c8ea4ba',id:'proj-syn-stage4-harbor-20261207'}
] as const;
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
const canonical=(v:any):string=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);
const catalog=[...MODULE_IDS],standard=[...CHASSIS_STANDARD_MODULE_IDS];
let stage='initialize';
const store=createFactoryPreviewSupabaseStore();
async function main(){
 try{
  const ready=await store.ready();assert.equal(ready.ayfPrivateAccess,false);
  for(const f of cases){
   stage=f.name+' reviewed source';
   const source={organizationId:f.sourceOrg,actor:{email:f.sourceActor,role:'admin'}};
   const original=await store.readPrincipalSnapshot(f.sourceId,source,true);
   const originalDelivery=await store.reviewDelivery(f.sourceId,source);
   assert.equal(originalDelivery.sha256,f.sourceSha);
   assert.equal(hash(originalDelivery.artifact),f.sourceSha);
   const qa=evaluatePrincipalSupervision({...original,scope:{organizationId:f.sourceOrg,projectId:f.sourceId},catalog,standard});
   assert.ok(qa.quality.structuralPass&&qa.operations.auditComplete);
   assert.ok(original.project.state.principalNativeBricks.checks.crossTenantDenied);
   const reviewed=FactoryDeliveryArtifact.parse(JSON.parse(originalDelivery.artifact)).solution!;
   const t=tenants[f.name];
   const builder={organizationId:t.previewOrganizationId,actor:{email:'stage4-builder-'+f.name+'@ea.invalid',role:'admin'}};
   const reviewer={organizationId:t.previewOrganizationId,actor:{email:'stage4-quality-'+f.name+'@ea.invalid',role:'admin'}};
   const viewer={organizationId:t.previewOrganizationId,actor:{email:'principal-acceptance-'+f.name+'@ea.invalid',role:'viewer'}};
   const foreign=cases.find(c=>c.name!==f.name)!;
   const other=tenants[foreign.name];
   const otherViewer={organizationId:other.previewOrganizationId,actor:{email:'principal-acceptance-'+foreign.name+'@ea.invalid',role:'viewer'}};
   stage=f.name+' scoped manufacturing replay';
   // Reuse the actual reviewed fictional design, never claim a fresh vision analysis.
   const a=structuredClone(original.project.state.principalAssembly);
   a.organizationId=t.previewOrganizationId;a.projectId=f.id;
   a.requestDigest=hash(canonical({source:reviewed.assemblyDigest,org:t.previewOrganizationId,project:f.id,kind:'reviewed-fictional-design-replay'}));
   a.portal.bricks=a.portal.bricks.map((m:any)=>({...m,href:moduleHref(t.portalSlug,getModuleDefinition(m.id)!)}));
   let project=await store.getProject(f.id,builder);
   if(!project)project=await store.createProject({...builder,projectId:f.id,portalSlug:t.portalSlug,state:{synthetic:true}});
   if(!project.state.principalAssembly)project=await store.savePrincipalAssembly(f.id,project.revision,a,builder);
   assert.equal(project.state.principalAssembly.requestDigest,a.requestDigest);
   await runPrincipalHandoff(store,f.id,builder);
   const snapshot=await store.readPrincipalSnapshot(f.id,reviewer);
   const report=evaluatePrincipalSupervision({...snapshot,scope:{projectId:f.id,organizationId:t.previewOrganizationId},catalog,standard});
   assert.ok(report.quality.structuralPass&&report.operations.auditComplete);
   assert.ok(Object.values(snapshot.project.state.principalNativeBricks.checks).every(v=>v===true));
   assert.equal(snapshot.project.state.principalNativeBricks.pending.length,0);
   const prepared=await store.reviewDelivery(f.id,reviewer);
   const artifact=FactoryDeliveryArtifact.parse(JSON.parse(prepared.artifact));
   assert.equal(hash(prepared.artifact),prepared.sha256);
   assert.equal(artifact.projectId,f.id);assert.equal(artifact.report.tenant,t.previewOrganizationId);
   assert.equal(canonical(artifact.solution),canonical({...reviewed,assemblyDigest:a.requestDigest}));
   assert.equal(canonical(buildFactorySolutionSnapshot(a,t.previewOrganizationId,f.id)),canonical(artifact.solution));
   stage=f.name+' fictional approval boundary';
   if(prepared.status==='awaiting-approval'){
    assert.equal(await store.readDelivery(f.id,t.portalSlug,viewer),null);
    assert.equal((await store.changeDelivery(f.id,builder,{action:'approve',sha256:prepared.sha256})).error,'independent-approval-required');
    assert.equal((await store.changeDelivery(f.id,builder,{action:'publish',sha256:prepared.sha256})).error,'approval-required');
    assert.equal((await store.changeDelivery(f.id,reviewer,{action:'approve',sha256:'0'.repeat(64)})).error,'digest-mismatch');
    // Synthetic test-role approval only, not a real human or Production approval.
    assert.equal((await store.changeDelivery(f.id,reviewer,{action:'approve',sha256:prepared.sha256})).status,'approved');
   }
   stage=f.name+' fictional delivery';
   const published=await store.changeDelivery(f.id,reviewer,{action:'publish',sha256:prepared.sha256});
   assert.equal(published.status,'published');assert.equal(published.sha256,prepared.sha256);
   const own=await store.readDelivery(f.id,t.portalSlug,viewer);
   assert.equal(own.sha256,prepared.sha256);
   assert.equal(await store.readDelivery(f.id,t.portalSlug,otherViewer),null);
   assert.equal(await store.readDelivery(f.id,other.portalSlug,viewer),null);
   stage=f.name+' durable member workflow';
   const receipt=await store.clientWorkspace(f.id,t.portalSlug,viewer,true,runClientWorkspace);
   assert.equal(receipt?.receipt?.state,'submitted');
   assert.deepEqual(await store.clientWorkspace(f.id,t.portalSlug,viewer,false,runClientWorkspace),receipt);
   assert.deepEqual(await store.clientWorkspace(f.id,t.portalSlug,viewer,true,runClientWorkspace),receipt);
   assert.equal(await store.clientWorkspace(f.id,t.portalSlug,otherViewer,true,runClientWorkspace),null);
   const config=JSON.parse(process.env.EA_FACTORY_PREVIEW_IDENTITIES!);
   const principal={realm:'client',previewOrganizationId:t.previewOrganizationId,portalSlug:t.portalSlug,actor:{email:String(config[f.name].email).trim().toLowerCase(),role:'viewer'}};
   // Verify configured client's authorization without signing in or submitting as that person.
   assert.equal((await store.readDelivery(f.id,t.portalSlug,{organizationId:t.previewOrganizationId,actor:principal.actor})).sha256,prepared.sha256);
   assert.ok(await scopedClientWorkspace(store,principal,f.id,false,runClientWorkspace));
   assert.equal(await scopedClientWorkspace(store,principal,foreign.id,false,runClientWorkspace),null);
   console.log('STAGE4 SYNTHETIC DELIVERY PASS',f.name,f.id,prepared.sha256);
  }
  console.log('TWO-TENANT SYNTHETIC DELIVERY REHEARSAL PASS; real client login, live entitlement, and human production approval remain separate.');
 }finally{await store.close()}
}
main().catch(e=>{console.error('STAGE4 FAILED',stage,e?.name??'Error',e?.code??'',e?.status??'',typeof e?.message==='string'&&/^[A-Za-z .-]{1,140}$/.test(e.message)?e.message:'');process.exitCode=1});
