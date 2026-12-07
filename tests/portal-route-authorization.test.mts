import {test} from 'node:test';
import assert from 'node:assert/strict';
import {authorizePortalRoute,type PortalAuthorizationInput} from '../lib/modules/portal-request-authorization';
import {createFinalFamily} from '../lib/bricks/final-family-engine';
import type {BrickTenant} from '../lib/bricks/durable';
const fixture:PortalAuthorizationInput={routeSlug:'alpha',sessionSlug:'alpha',sessionOrgId:'recAlpha',sessionEmail:'member@example.invalid',sessionRole:'owner',syntheticAllowed:false,organization:{id:'recAlpha',status:'Active'},membership:{organizationId:'recAlpha',userEmail:'member@example.invalid',role:'viewer',status:'active'},requiredRole:'viewer'};
test('live membership overrides stale elevated session claims',()=>{
 assert.deepEqual(authorizePortalRoute(fixture),{ok:true,role:'viewer'});
 assert.deepEqual(authorizePortalRoute({...fixture,requiredRole:'staff'}),{ok:false,reason:'role-insufficient'});
});
test('cross-tenant route, suspended membership and organization mismatch denied',()=>{
 for(const bad of [{routeSlug:'beta'},{membership:null},{membership:{...fixture.membership!,status:'suspended'}},{organization:{id:'recBeta',status:'Active'}},{organization:{id:'recAlpha',status:'Suspended'}},{sessionEmail:'different@example.invalid'},{sessionOrgId:undefined}]){
  assert.equal(authorizePortalRoute({...fixture,...bad}).ok,false);
 }
});
test('synthetic organization denied in production and constrained in dev',()=>{
 assert.equal(authorizePortalRoute({...fixture,sessionOrgId:'org_alpha'}).ok,false);
 assert.equal(authorizePortalRoute({...fixture,syntheticAllowed:true,sessionOrgId:'org_beta'}).ok,false);
 assert.equal(authorizePortalRoute({...fixture,syntheticAllowed:true,sessionOrgId:'org_alpha'}).ok,true);
});
test('member cannot create or replay a staff-only update',async()=>{
 const tenant={organizationId:'recAlpha',portalSlug:'alpha'};
 const records=new Map<string,BrickTenant>();
 const api=createFinalFamily({async admit(){},async read<T extends BrickTenant>(_t:BrickTenant,id:string){return (records.get(id)??null) as T|null},async write<T extends BrickTenant>(_t:BrickTenant,id:string,row:T){records.set(id,row);return row}});
 const input={key:'private',title:'Internal',body:'Staff review',visibility:'staff'};
 await api.saveFinal(tenant,'update-hub',input,'staff');
 await assert.rejects(api.saveFinal(tenant,'update-hub',input,'member'));
 await assert.rejects(api.saveFinal(tenant,'update-hub',{...input,visibility:'member'},'member'));
 await assert.rejects(api.saveFinal(tenant,'update-hub',{...input,key:'new'},'member'));
 assert.deepEqual(await api.listFinal(tenant,'update-hub','member'),[]);
});
