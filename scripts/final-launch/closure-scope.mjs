import {expectedCells,MODULES,verifyBundle,verifyCheckpoint} from './verify-operational-evidence.mjs';
import {evaluate} from '../../lib/ea-principal/closure.mjs';
import {readFileSync,realpathSync} from 'node:fs';
import {relative,sep,isAbsolute} from 'node:path';
import assert from 'node:assert/strict';
const dir='scripts/final-launch/',client='app/factory-preview/',connect='src/bricks/ea-connect-digital-cards/';
export const tasks=[
 {id:'verifier',inputs:[dir+'verify-operational-evidence.mjs',dir+'test-operational-evidence.mjs'],script:dir+'test-operational-evidence.mjs'},
 {id:'connect',inputs:[...['certification-scope','core','repository','preview-db'].map(f=>connect+f+'.mjs'),dir+'check-connect-scope.mjs'],script:dir+'check-connect-scope.mjs'},
 {id:'sign-in',inputs:[client+'sign-in/sign-in-form.tsx',dir+'sign-in-fixtures.mjs'],script:dir+'sign-in-fixtures.mjs'},
 {id:'browser',inputs:[client+'run-client-checks.mjs',client+'client-checks.tsx',client+'delivery/[slug]/[projectId]/page.tsx',dir+'client-browser-fixtures.cjs',dir+'client-acceptance.mjs','config/closure/ea-646.json'],script:dir+'client-browser-fixtures.cjs'},
 {id:'hosted-adapter',inputs:[dir+'hosted-observations.mjs',dir+'protected-preflight.mjs',dir+'qr-decode.mjs',dir+'test-hosted-observations.mjs','lib/modules/registry.ts','config/closure/ea-646.json'],script:dir+'test-hosted-observations.mjs'},
 {id:'closure',inputs:['lib/ea-principal/closure.mjs','config/closure/ea-646.json',dir+'closure-scope.mjs',dir+'run-closure.mjs',dir+'test-closure.mjs',dir+'verify-operational-evidence.mjs'],script:dir+'test-closure.mjs'}
];
for(const task of tasks)if(['verifier','browser','hosted-adapter','closure'].includes(task.id))task.inputs.push(dir+'release-target.mjs');
tasks.find(t=>t.id==='closure').inputs.push(dir+'test-release-target.mjs',dir+'test-run6.mjs',dir+'run6-browser.mjs',dir+'run6-actions.mjs','lib/bricks/content-report.mjs',dir+'run6-lifecycle.mjs',dir+'run6-commercial.mjs','lib/run6/scope.mjs','config/ea-storefront-catalog.json');
export function requirements(id){
 const [,lane,module]=id.split('/');
 if(lane==='module')return ['module',...({connect:['connect'],billing:['payment'],landing:['commerce'],intake:['commerce']}[module]??[])];
 return ({client:['client'],'commercial-acquisition':['commerce','connect'],'commercial-fulfillment':['payment'],'commercial-delivery':['delivery','client'],recovery:['recovery']})[lane];
}
export function close(contract,sourceChecks,bundle,keyFile){
 const {release:r}=contract,cells=expectedCells();
 assert.deepEqual(Object.keys(contract.modules).sort(),[...MODULES].sort());
 assert.deepEqual(Object.keys(sourceChecks).sort(),tasks.map(t=>t.id).sort());
 const receipts=new Set();
 let verification=null,hold='Independent signed evidence bundle and trusted public key unavailable';
 if(bundle&&keyFile){
  try{
   const rel=relative(realpathSync(bundle),realpathSync(keyFile));
   assert(rel==='..'||rel.startsWith('..'+sep)||isAbsolute(rel));
   const pins={directory:bundle,publicKey:readFileSync(keyFile),expectedCommit:r.commit,
    expectedTree:r.tree,expectedDeployment:r.deployment,expectedOrigin:r.origin,
    expectedProjects:r.projects,expectedDeliveryHashes:r.hashes};
   const partial=verifyCheckpoint(pins);
   for(const name of partial.checks)receipts.add(name);
   if(receipts.size===Object.values(cells).flat().length){
    verification=verifyBundle(pins);
    hold=null;
   }else hold='Signed checkpoint retained. Remaining checks require independent evidence.';
  }catch{receipts.clear();hold='Evidence rejected. Check signature, release pins, coverage and digests.'}
 }
 const result=evaluate({cells,receipts,requirements,context:contract.prerequisites,verified:!!verification,sourceChecks});
 for(const [id,row] of Object.entries(result.backlog)){
  const [tenant,lane,module]=id.split('/');
  if(tenant!=='shared')row.project=r.projects[tenant];
  if(lane==='module')Object.assign(row,contract.modules[module]);
 }
 return {...result,release:r,sourceChecks,verification,hold};
}
