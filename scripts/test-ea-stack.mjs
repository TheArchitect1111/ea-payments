import {executionContractAllowsDelivery} from '../lib/factory-execution-contract.mjs'
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign} from 'node:crypto'
import {portalBuilder} from '../lib/factory-builders/portal-builder.mjs'
import {discoverStack} from '../lib/factory-stack.mjs'
import {createWorkOrder,workOrderToArtifactDraft} from '../lib/factory-work-order.mjs'
import {digest,inspectPremium} from '../lib/factory-premium.mjs'
import catalog from '../config/ea-storefront-catalog.json' with {type:'json'}
const projectId='local'
const order=createWorkOrder({id:'wo-1',title:'Portal',type:'portal',projectId,provenance:{sourceArtifactIds:['brief']}})
const artifacts=[{id:'brief',projectId,kind:'creative_direction'},{...workOrderToArtifactDraft(order),projectId}]
for(const {slug} of catalog.products){
 const plan=discoverStack({...order,payload:{product:slug}},artifacts)
 assert.ok(plan.resources.includes('reference/'+slug))
 assert.equal(plan.quality.minimum,9)
}
assert.equal(catalog.products.length,22)
assert.throws(()=>discoverStack({...order,payload:{product:'absent'}}))
assert.throws(()=>portalBuilder.build({...order,payload:{decision:'build'}},{artifacts}))
assert.throws(()=>portalBuilder.build(order,{projectId:'other',artifacts}))
for(const sources of [[],[{id:'brief'}],[{id:'other',projectId}]]){
 assert.throws(()=>portalBuilder.build(order,{projectId,artifacts:sources}),/Unresolved discovery lineage/)
}
assert.throws(()=>portalBuilder.build({...order,provenance:{sourceArtifactIds:['brief','missing']}},{projectId,artifacts}),/Unresolved discovery lineage/)
assert.throws(()=>portalBuilder.build(order,{projectId,artifacts:[{id:'brief',projectId:'other'}]}),/Mixed projects/)
const scoped=discoverStack(order,[...artifacts,{projectId:'other',id:'foreign',kind:'creative_direction'}])
assert.deepEqual(scoped.knowledge,['brief'])
const {drafts}=portalBuilder.build(order,{projectId,artifacts})
artifacts.push(...drafts.map(a=>({...a,projectId})))
const completed=drafts.at(-1).data.workOrder
const deliverable=drafts[1].data.deliverable
const sources=[artifacts[2]]
const pass=()=>inspectPremium(projectId,artifacts).every(r=>r.accepted)
assert.ok(!pass())
const {privateKey,publicKey}=generateKeyPairSync('ed25519')
process.env.EA_STACK_REVIEW_PUBLIC_KEY=publicKey.export({type:'spki',format:'pem'})
const premium={order:order.id,project:projectId,reviewer:'test-review',binding:digest({order:completed,deliverable,sources}),criticalDefects:0,inspected:true,reference:'test reference',comparison:'synthetic test only',renderArtifactId:'image',renderSha256:digest('fixture'),scores:{visual:9,functionality:9,accessibility:9,brand:9}}
const review={kind:'experience_review',projectId,id:'review',data:{}}
artifacts.push({id:'image',projectId,data:{renderSha256:premium.renderSha256}},review)
function check(changes,expected){
 const p={...premium,...changes}
 review.data={premium:p,signature:sign(null,Buffer.from(digest(p)),privateKey).toString('base64')}
 assert.equal(pass(),expected,JSON.stringify(changes))
}
check({},true)
const green={status:'passed',deliveryAllowed:true,contractId:'contract'}
const deliver=()=>executionContractAllowsDelivery({projectId,id:'contract',workOrderId:order.id,immutableRules:{deliveryBlockedUntilPassed:true}},green,{assetIntegrity:green,visualFidelity:green,artifacts})
assert.ok(deliver())
assert.ok(!inspectPremium(projectId,artifacts,'unexpected-target').every(r=>r.accepted))
assert.ok(!inspectPremium(projectId,artifacts.slice(2)).every(r=>r.accepted))
for(const changes of [{criticalDefects:1},{inspected:false},{project:'other'},{reviewer:'portal'},{comparison:''},{scores:{...premium.scores,visual:8.99}},{renderArtifactId:'absent'},{binding:'stale'}])check(changes,false)
check({},true)
sources[0].data.modified=true
assert.ok(!pass())
delete sources[0].data.modified
review.data.signature='forged'
assert.ok(!deliver())
assert.ok(!pass())
check({},true)
delete completed.payload.stack
assert.ok(!pass())
console.log('PASS 22 offering mappings, project boundaries, strategy evidence, signature, scores, tampering and missing discovery')
