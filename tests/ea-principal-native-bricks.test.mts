import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runPrincipalNativeBrickAcceptance} from '../lib/ea-principal-native-bricks';
const fixture=(suffix='alpha')=>{
 const projectId='proj-syn-native-'+suffix,organizationId='org_preview_'+suffix;
 return {projectId,organizationId,portalSlug:'native-'+suffix,status:'ACTIVE',state:{synthetic:true,principalAssembly:{projectId,organizationId,releaseAuthorized:false,requestDigest:'a'.repeat(64),plan:{bricks:['dashboard','amplifi','update-hub','simplifi']}}} as Record<string,any>};
};
test('native shared engine generates, reviews, responds and denies unauthorized reads',async()=>{
 const p=fixture(),e=await runPrincipalNativeBrickAcceptance(p);
 assert.equal(Object.keys(e.checks).length,11);
 assert.ok(Object.values(e.checks).every(Boolean));
 assert.equal(Object.keys(e.records).length,9);
 assert.equal(e.releaseAuthorized,false);
 assert.deepEqual(e.pending,[]);
 assert.deepEqual(e.dashboard,{draftCount:1,updateCount:1,captureCount:1,routedCount:1});
 assert.ok(!JSON.stringify(e).includes('example.invalid'));
 assert.ok(!JSON.stringify(e).includes('"email"'));
 assert.equal(e.magnifi?.scope,'synthetic-analysis-review');
 assert.equal(e.magnifi?.acts.length,7);assert.equal(e.magnifi?.roadmap.length,3);
 assert.equal(e.magnifi?.shared,false);assert.equal(e.magnifi?.releaseAuthorized,false);
 assert.ok(e.magnifi&&Object.hasOwn(e.records,e.magnifi.captureId));
 assert.equal(e.checks.simplifiCapture,true);assert.equal(e.checks.dashboardContent,true);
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

test('Simplifi is not provisioned when absent from approved plan',async()=>{
 const p=fixture();p.state.principalAssembly.plan.bricks.pop();
 const e=await runPrincipalNativeBrickAcceptance(p);
 assert.equal(Object.keys(e.records).length,6);assert.equal(Object.keys(e.checks).length,9);
 assert.equal(e.magnifi,undefined);assert.equal(e.dashboard.captureCount,0);assert.equal(e.checks.simplifiCapture,undefined);
});
