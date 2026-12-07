import assert from 'node:assert/strict';
import {createFactoryPreviewSupabaseStore,FACTORY_PREVIEW_PROJECT_REF} from '../lib/factory-preview-supabase-store.mjs';
import {runClientWorkspace} from '../lib/ea-client-workspace';
import {FACTORY_PREVIEW_CERTIFICATION_TENANTS as tenants} from '../lib/factory-preview-certification-tenants';
import {scopedClientWorkspace} from '../lib/ea-preview-workspace-actor';
const required=['EA_FACTORY_PREVIEW_DATABASE_URL','EA_FACTORY_PREVIEW_CONTEXT_SECRET','EA_FACTORY_PREVIEW_DATABASE_CA_PEM','EA_FACTORY_PREVIEW_IDENTITIES'];
if(required.some(k=>!process.env[k]?.trim()))throw Error('Required Preview-only configuration unavailable; no operation performed.');

const alphaId='proj-syn-1796423140129-7xoero',betaId='proj-syn-beta-cert-20261206';
const context=(name:'alpha'|'beta')=>{
 const t=tenants[name],email='principal-acceptance-'+name+'@ea.invalid';
 assert.match(email,/^[^@\s]+@[^@\s]+\.[^@\s]+$/);
 return {organizationId:t.previewOrganizationId,actor:{email,role:'viewer'}};
};
if(process.env.VERCEL!=='1'||process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='ea/principal-execution-20261207')throw Error('Protected Preview build required');
let stage='configuration';
async function main(){
 const store=createFactoryPreviewSupabaseStore();
 try{
  stage='database boundary';const boundary=await store.ready();
  assert.equal(boundary.projectRef,FACTORY_PREVIEW_PROJECT_REF);
  assert.equal(boundary.ayfPrivateAccess,false);
  stage='configured identity validation';const a=context('alpha'),b=context('beta');
  assert.notEqual(a.actor.email,b.actor.email);
  for(const [c,t,id,other] of [[a,tenants.alpha,alphaId,betaId],[b,tenants.beta,betaId,alphaId]] as const){
   stage=t.name+' cross-tenant read';assert.equal(await store.clientWorkspace(other,t.portalSlug,c,false,runClientWorkspace),null);
   stage=t.name+' cross-tenant write';assert.equal(await store.clientWorkspace(other,t.portalSlug,c,true,runClientWorkspace),null);
   stage=t.name+' own viewer read';const before=await store.clientWorkspace(id,t.portalSlug,c,false,runClientWorkspace);
   assert.ok(before,'Authorized viewer read required');
   stage=t.name+' durable submit';const first=await store.clientWorkspace(id,t.portalSlug,c,true,runClientWorkspace);
   assert.equal(first?.receipt?.state,'submitted');
   stage=t.name+' durable readback';assert.deepEqual(await store.clientWorkspace(id,t.portalSlug,c,false,runClientWorkspace),first);
   stage=t.name+' replay';assert.deepEqual(await store.clientWorkspace(id,t.portalSlug,c,true,runClientWorkspace),first);
   console.log(t.name+': viewer scope, durable submit, readback, replay and cross-tenant read/write denial PASS');
  }
  // Read the actual configured client-realm mapping without creating a user session or submitting on a person's behalf.
  const identities=JSON.parse(process.env.EA_FACTORY_PREVIEW_IDENTITIES!);
  for(const [name,t,id,foreign] of [['alpha',tenants.alpha,alphaId,betaId],['beta',tenants.beta,betaId,alphaId]] as const){
   stage=t.name+' actual client realm read';
   const principal={realm:'client',previewOrganizationId:t.previewOrganizationId,portalSlug:t.portalSlug,actor:{email:String(identities[name].email).trim().toLowerCase(),role:'viewer'}};
   assert.ok(await scopedClientWorkspace(store,principal,id,false,runClientWorkspace));
   assert.equal(await scopedClientWorkspace(store,principal,foreign,false,runClientWorkspace),null);
   assert.equal(await scopedClientWorkspace(store,{...principal,realm:'admin'},id,false,runClientWorkspace),null);
   console.log(t.name+': configured client realm and original membership read PASS');
  }
  console.log('HOSTED SANDBOX WORKSPACE STORAGE: PASS');
  console.log('Browser rendering and interactive session acceptance: not exercised by this test.');
 }finally{await store.close()}
}
main().catch((e)=>{console.error('WORKSPACE ACCEPTANCE FAILED:', stage,e?.name??'Error', e?.code??'', e?.status??'');process.exitCode=1});
