import assert from 'node:assert/strict';
import {certificationScope} from '../../src/bricks/ea-connect-digital-cards/certification-scope.mjs';
import {makeCardRepository} from '../../src/bricks/ea-connect-digital-cards/repository.mjs';
import {randomUUID} from 'node:crypto';
const orgs=['org_preview_ea-factory-alpha','org_preview_ea-factory-beta'];
const env={VERCEL:'1',VERCEL_ENV:'preview',EA_FACTORY_PREVIEW_STORAGE:'1',VERCEL_GIT_COMMIT_REF:'ea/final-release-preview-20261205',EA_CONNECT_646_PREVIEW:'1',EA_FACTORY_PREVIEW_TENANT_MAP_JSON:JSON.stringify({recEaFactoryPreviewAlpha:orgs[0],recEaFactoryPreviewBeta:orgs[1]})};
for(const patch of [{VERCEL:'0'},{VERCEL_ENV:'production'},{EA_FACTORY_PREVIEW_STORAGE:'0'},{VERCEL_GIT_COMMIT_REF:'master'},{EA_CONNECT_646_PREVIEW:'0'},{EA_CONNECT_CARD_PREVIEW:'false'},{EA_CONNECT_CARD_PREVIEW_TENANT:'legacy'},{EA_FACTORY_PREVIEW_TENANT_MAP_JSON:'{'},{EA_FACTORY_PREVIEW_TENANT_MAP_JSON:JSON.stringify({recEaFactoryPreviewAlpha:orgs[1],recEaFactoryPreviewBeta:orgs[0]})}])assert.equal(certificationScope({...env,...patch}),null);
delete process.env.EA_CONNECT_CARD_PREVIEW_TENANT;
Object.assign(process.env,env,{EA_CONNECT_CARD_PREVIEW:'true'});
const scoped=certificationScope();
assert.throws(()=>scoped.resolve('other'));
assert(!scoped.acceptsSlug('ea-factory-preview-synthetic'));
const rows=new Map();
const repo=makeCardRepository(async(actor,work)=>work({async query(sql,args){
 if(sql.startsWith('insert')){
  const [id,org,owner,revision,draft]=args;
  assert.equal(actor.tenantId,org);assert.equal(actor.ownerId,owner);
  if(rows.has(org))return {rowCount:0};
  rows.set(org,{id,organization_id:org,owner_email:owner,revision,draft:JSON.parse(draft),published:null});
  return {rowCount:1};
 }
 assert(sql.startsWith('select '));assert.deepEqual(args.slice(0,2),[actor.tenantId,actor.ownerId]);
 const row=rows.get(args[0]);
 return {rows:row&&row.owner_email===args[1]&&(!args[2]||row.id===args[2])?[row]:[]};
}}));
for(const [i,tenantId] of orgs.entries()){
 const name=i?'Beta':'Alpha';
 assert.equal(scoped.resolve('recEaFactoryPreview'+name),tenantId);
 assert(scoped.acceptsSlug('ea-factory-preview-'+name.toLowerCase()));
 const a={tenantId,role:'staff',admitted:true,active:true,ownerId:'fixture@example.invalid'};
 for(const patch of [{role:'viewer'},{active:false},{admitted:false},{tenantId:'other'}])await assert.rejects(repo.current({...a,...patch}));
 assert.equal(await repo.current(a),null);
 const fields={name,showWebsite:false,showEmail:false,showPhone:false};
 const id=randomUUID();await repo.mutate(a,id,0,'create',fields);
 assert.equal((await repo.current(a)).draft.name,name);
 assert.equal(await repo.current({...a,ownerId:'second@example.invalid'}),null);
 await assert.rejects(repo.mutate(a,id,0,'create',fields));
 await assert.rejects(repo.mutate(a,id,1,'publish'),/Private rehearsal/);
 assert.equal((await repo.current(a)).published,null);
}
assert.equal(rows.size,2);
console.log('PASS isolated scope, mappings, role checks, private drafts, owner filtering, replay and publication hold. Simulated storage only.');
