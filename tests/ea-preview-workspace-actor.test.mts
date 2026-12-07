import assert from 'node:assert/strict';
import {test} from 'node:test';
import {previewClientWorkspaceActor,scopedClientWorkspace} from '../lib/ea-preview-workspace-actor';
const p={realm:'client',previewOrganizationId:'org_preview_alpha',portalSlug:'alpha',actor:{email:'member@example.invalid',role:'viewer'}};
test('workspace realm derives unique actor and always revalidates original delivery',async()=>{
 const alias=previewClientWorkspaceActor(p.actor.email,p.previewOrganizationId);
 assert.equal(alias.role,'viewer');
 assert.notEqual(alias.email,p.actor.email);
 assert.notEqual(alias.email,previewClientWorkspaceActor(p.actor.email,'org_preview_beta').email);
 assert.deepEqual(alias,previewClientWorkspaceActor(' MEMBER@example.invalid ',p.previewOrganizationId));
 let calls=0;
 const store={async readDelivery(id:string,slug:string,c:any){assert.equal(c.actor.email,p.actor.email);return id==='own'?{status:'published'}:null},async clientWorkspace(id:string,slug:string,c:any,submit:boolean){calls++;assert.equal(c.actor.email,alias.email);assert.equal(submit,false);return {receipt:null}}};
 assert.deepEqual(await scopedClientWorkspace(store,p,'own',false,()=>{}),{receipt:null});
 assert.equal(await scopedClientWorkspace(store,p,'foreign',false,()=>{}),null);
 assert.equal(await scopedClientWorkspace(store,{...p,realm:'admin'},'own',false,()=>{}),null);
 assert.equal(calls,1);
});
