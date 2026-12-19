import {generateKeyPairSync,sign} from 'node:crypto'
import assert from 'node:assert/strict'
import {stackReceipt} from '../src/stack.js'
const {privateKey,publicKey}=generateKeyPairSync('ed25519')
process.env.EA_STACK_REVIEW_PUBLIC_KEY=String(publicKey.export({type:'spki',format:'pem'}))
const job={project:'test',id:'job',manifestRef:'manifest',artifactId:'one',deliverable:'site',approved:true,nextSteps:['review']}
const gate={status:'PASS',sourceCommit:'fixture',gates:Object.fromEntries(['functional','mobileVisual','desktopVisual','creativeCritic'].map(name=>[name,{status:'PASS',proof:'fixture'}]))}
const plan={job:'job',project:'test',manifest:'manifest',artifact:'one',outcome:'site',version:1,tools:['website'],resources:['skin'],knowledge:['brief'],protocols:['premium'],decision:'reuse'}
function issue(p:object){
 const statement=JSON.stringify(p)
 return {...gate,stack:{statement,signature:sign(null,Buffer.from(statement),privateKey).toString('base64')}}
}
assert.throws(()=>stackReceipt(job,gate,'plan'))
assert.throws(()=>stackReceipt(job,issue({...plan,decision:'build'}),'plan'))
assert.ok(stackReceipt(job,issue(plan),'plan'))
assert.throws(()=>stackReceipt(job,issue(plan),'review'))
const review={...plan,inspected:true,criticalDefects:0,reviewer:'review',score:9,comparison:'test',renderSha256:'a'.repeat(64),commit:gate.sourceCommit,gates:gate.gates}
assert.ok(stackReceipt(job,issue(review),'review'))
for(const patch of [{artifact:'other'},{score:8.9},{criticalDefects:1},{reviewer:'website'},{commit:'old'},{resources:[]},{inspected:false}])assert.throws(()=>stackReceipt(job,issue({...review,...patch}),'review'))
assert.throws(()=>stackReceipt(job,{...issue({...review,gates:{}}),gates:{}},'review'))
console.log('PASS controller receipt checks')
