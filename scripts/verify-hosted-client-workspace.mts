import assert from 'node:assert/strict';
import {createFactoryPreviewSupabaseStore,FACTORY_PREVIEW_PROJECT_REF} from '../lib/factory-preview-supabase-store.mjs';
import {runClientWorkspace} from '../lib/ea-client-workspace';
import {FACTORY_PREVIEW_CERTIFICATION_TENANTS as tenants} from '../lib/factory-preview-certification-tenants';
const required=['EA_FACTORY_PREVIEW_DATABASE_URL','EA_FACTORY_PREVIEW_CONTEXT_SECRET','EA_FACTORY_PREVIEW_DATABASE_CA_PEM','EA_FACTORY_PREVIEW_IDENTITIES'];
if(required.some(k=>!process.env[k]?.trim()))throw Error('Required Preview-only configuration unavailable; no operation performed.');
const configured=JSON.parse(process.env.EA_FACTORY_PREVIEW_IDENTITIES!);
const alphaId='proj-syn-1796423140129-7xoero',betaId='proj-syn-beta-cert-20261206';
const context=(name:'alpha'|'beta')=>{
 const t=tenants[name],email=String(configured[name]?.email??'').trim().toLowerCase();
 assert.match(email,/^[^@\s]+@[^@\s]+\.[^@\s]+$/);
 return {organizationId:t.previewOrganizationId,actor:{email,role:'viewer'}};
};
async function main(){
 const store=createFactoryPreviewSupabaseStore();
 try{
  const boundary=await store.ready();
  assert.equal(boundary.projectRef,FACTORY_PREVIEW_PROJECT_REF);
  assert.equal(boundary.ayfPrivateAccess,false);
  const a=context('alpha'),b=context('beta');
  assert.notEqual(a.actor.email,b.actor.email);
  for(const [c,t,id,other] of [[a,tenants.alpha,alphaId,betaId],[b,tenants.beta,betaId,alphaId]] as const){
   assert.equal(await store.clientWorkspace(other,t.portalSlug,c,false,runClientWorkspace),null);
   assert.equal(await store.clientWorkspace(other,t.portalSlug,c,true,runClientWorkspace),null);
   const before=await store.clientWorkspace(id,t.portalSlug,c,false,runClientWorkspace);
   assert.ok(before,'Authorized viewer read required');
   const first=await store.clientWorkspace(id,t.portalSlug,c,true,runClientWorkspace);
   assert.equal(first?.receipt?.state,'submitted');
   assert.deepEqual(await store.clientWorkspace(id,t.portalSlug,c,false,runClientWorkspace),first);
   assert.deepEqual(await store.clientWorkspace(id,t.portalSlug,c,true,runClientWorkspace),first);
   console.log(t.name+': viewer scope, durable submit, readback, replay and cross-tenant read/write denial PASS');
  }
  console.log('HOSTED SANDBOX WORKSPACE STORAGE: PASS');
  console.log('Browser rendering and interactive session acceptance: not exercised by this test.');
 }finally{await store.close()}
}
main().catch((e)=>{console.error('WORKSPACE ACCEPTANCE FAILED:', e?.name??'Error', e?.code??'', e?.status??'');process.exitCode=1});
