import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createFactoryPreviewSupabaseStore} from '../lib/factory-preview-supabase-store.mjs';
import {compileFactoryPlan} from '../lib/factory-principal-plan.mjs';
import {buildPrincipalWebsiteDraft} from '../lib/factory-principal-presentation.mjs';
import {runPrincipalHandoff} from '../lib/ea-principal-handoff';
import {MODULE_IDS,CHASSIS_STANDARD_MODULE_IDS} from '../lib/modules/registry';
const org='org_preview_ea-factory-synthetic',projectId='proj-syn-principal-handoff-20261207',slug='ea-factory-preview-synthetic';
const context={organizationId:org,actor:{email:'principal-handoff-fixture@ea.invalid',role:'admin'}};
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
async function main(){
 if(process.env.VERCEL!=='1'||process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='ea/principal-execution-20261207')throw Error('Protected Preview only');
 const store=createFactoryPreviewSupabaseStore();
 try{
  await store.ready();
  let p=await store.getProject(projectId,context);
  if(!p)p=await store.createProject({...context,projectId,portalSlug:slug,state:{synthetic:true}});
  // This fixture is deliberately a deterministic recipe, not claimed as real vision evidence.
  const website={assetId:'fixture-website-recipe',sha256:digest('Fictional workshop website recipe v1')};
  const portal={assetId:'fixture-portal-recipe',sha256:digest('Fictional workshop portal recipe v1')};
  const modules=[...CHASSIS_STANDARD_MODULE_IDS].sort();
  const requirements=['Member dashboard','Marketing draft review','Project updates'];
  const plan=compileFactoryPlan({websiteDesign:website,portalDesign:portal,businessRequirements:requirements,requiredModules:modules},[...MODULE_IDS],[...CHASSIS_STANDARD_MODULE_IDS]);
  assert.ok(plan.ok);
  if(!p.state.principalAssembly){
   const design={headline:'Build your next chapter',description:'Fictional workshop for business planning.',primaryColor:'#172D3B',accentColor:'#C99753',presentation:{layout:'centered',tone:'light',density:'spacious',ctaLabel:'Explore workspace',sections:[{kind:'services',title:'Plan your next steps',body:'Explore a structured fictional workshop.'}]}};
   const a={version:1,status:'assembled-draft-review-required',projectId,organizationId:org,requestDigest:digest('principal-handoff-fixture-v1'),designEvidence:{website,portal,websiteProvider:'deterministic-fixture',portalProvider:'deterministic-fixture'},website:{compositionSignature:digest('fixture-layout-v1'),puckData:buildPrincipalWebsiteDraft({},'Fictional Workshop',design),presentation:design.presentation},portal:{headline:'Your workshop',description:'Fictional client workspace',primaryColor:design.primaryColor,accentColor:design.accentColor,presentation:{layout:'sidebar',tone:'light',density:'comfortable',navigation:modules},bricks:modules.map(id=>({id,name:id,requiredRole:'guest'}))},plan:plan.plan,mapping:{modules,coverage:requirements.map((_,index)=>({index,modules:[[ 'dashboard','amplifi','update-hub'][index]]})),missing:[],unsupportedInPreview:[]},releaseAuthorized:false,functionalVerification:false,visualFidelityVerified:false};
   await store.savePrincipalAssembly(projectId,p.revision,a,context);
  }
  const first=await runPrincipalHandoff(store,projectId,context);
  assert.equal(first.status,'awaiting-independent-approval');
  const second=await runPrincipalHandoff(store,projectId,context);
  assert.deepEqual(second,first);
  const delivery=await store.reviewDelivery(projectId,context);
  assert.equal(delivery.status,'awaiting-approval');
  assert.equal(delivery.sha256,first.sha256);
  console.log('AUTONOMOUS SYNTHETIC HANDOFF: PASS (deterministic recipe to durable unpublished package; replay verified)');
  console.log('Independent approval, actual visual acceptance and production release: HOLD');
 }finally{await store.close()}
}
main().catch(e=>{console.error('Handoff acceptance failed',e?.name??'Error',typeof e?.message==='string'&&/^[a-zA-Z .-]{1,100}$/.test(e.message)?e.message:'');process.exitCode=1});
