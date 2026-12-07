import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runPrincipalNativeBrickAcceptance} from '../lib/ea-principal-native-bricks';
const fixture=(suffix='alpha')=>{
 const projectId='proj-syn-native-'+suffix,organizationId='org_preview_'+suffix;
 return {projectId,organizationId,portalSlug:'native-'+suffix,status:'ACTIVE',state:{synthetic:true,principalAssembly:{projectId,organizationId,releaseAuthorized:false,requestDigest:'a'.repeat(64),plan:{bricks:['dashboard','amplifi','update-hub','simplifi']}}} as Record<string,any>};
};
test('native shared engine generates, reviews, responds and denies unauthorized reads',async()=>{
 const p=fixture(),e=await runPrincipalNativeBrickAcceptance(p);
 assert.equal(Object.keys(e.checks).length,8);
 assert.ok(Object.values(e.checks).every(Boolean));
 assert.equal(Object.keys(e.records).length,4);
 assert.equal(e.releaseAuthorized,false);
 assert.ok(e.pending.includes('simplifi'));assert.ok(e.pending.includes('dashboard'));
 p.state.principalNativeBricks=JSON.parse(JSON.stringify(e));
 assert.deepEqual(await runPrincipalNativeBrickAcceptance(p),e);
});
test('native engine rejects wrong tenant, inactive project, unadmitted capability and release elevation',async()=>{
 for(const variant of ['tenant','pause','unknown','release']){
  const p=fixture();
  if(variant==='tenant')p.state.principalAssembly.organizationId='org_preview_beta';
  if(variant==='pause')p.status='PAUSED';
  if(variant==='unknown')p.state.principalAssembly.plan.bricks.push('unregistered-brick');
  if(variant==='release')p.state.principalAssembly.releaseAuthorized=true;
  await assert.rejects(runPrincipalNativeBrickAcceptance(p));
 }
});
test('two projects have separate records; cross-tenant record tampering is rejected',async()=>{
 const a=fixture(),b=fixture('beta');
 const first=await runPrincipalNativeBrickAcceptance(a),second=await runPrincipalNativeBrickAcceptance(b);
 assert.ok(Object.keys(first.records).every(id=>!Object.hasOwn(second.records,id)));
 a.state.principalNativeBricks={...first,records:second.records};
 await assert.rejects(runPrincipalNativeBrickAcceptance(a),/Tenant mismatch/);
});
