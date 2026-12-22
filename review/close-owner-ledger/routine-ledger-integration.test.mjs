import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {runRoutine} from '../../lib/close-routine.mjs';
import {limits,sha,policyDigest,closeBatchCommitment} from '../../lib/run6/close-sandbox-policy.mjs';
const {publicKey,privateKey}=generateKeyPairSync('ed25519');
function fixture(expired=false,empty=false){
 const now=Math.floor(Date.now()/1000),email='operator@example.invalid';
 const context={actor:{email},organizationId:limits.tenant};
 const env={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:limits.branch,VERCEL_URL:'ea-payments-fixture-the-architects-projects-cc813778.vercel.app',
 VERCEL_GIT_COMMIT_SHA:'a'.repeat(40),VERCEL_DEPLOYMENT_ID:'dpl_test',EA_FACTORY_PREVIEW_STORAGE:'1',EA_CLOSE_TEST_COMMISSIONING_ENABLED:'1',
 EA_CLOSE_AUTOMATION_ENABLED:'1',EA_CLOSE_AUTOMATION_POLICY_SHA256:policyDigest,EA_CLIENT_FIRST_PILOT_TENANT:limits.tenant,EA_CLIENT_FIRST_PILOT_PREPARER_EMAIL:email,
 EA_CLOSE_APPROVED_TEST_ACCOUNT_ID:'acct_fixtureABCD',EA_CLOSE_OPERATIONS_SHA256:sha('fixture'),EA_SANDBOX_ISSUER_SHA256:sha(publicKey.export({type:'spki',format:'der'})),EA_SANDBOX_ISSUER_PUBLIC_KEY:publicKey.export({type:'spki',format:'pem'})};
 const b={kind:limits.kind,mandateDigest:sha('mandate'),policyDigest,operationsDigest:env.EA_CLOSE_OPERATIONS_SHA256,release:{repository:limits.repository,branch:limits.branch,commitSha:env.VERCEL_GIT_COMMIT_SHA,deploymentId:env.VERCEL_DEPLOYMENT_ID,deploymentUrl:'https://'+env.VERCEL_URL},
 operatorHash:sha(email),testAccountId:env.EA_CLOSE_APPROVED_TEST_ACCOUNT_ID,issued:now-120,expires:expired?now-1:now+600,requestIds:['b'.repeat(32),'c'.repeat(32)]};
 env.EA_CLOSE_MANDATE_SHA256=b.mandateDigest;env.EA_CLOSE_BATCH_COMMITMENT_SHA256=closeBatchCommitment(b);
 const raw=Buffer.from(JSON.stringify(b));const envelope={payload:raw.toString('base64url'),signature:sign(null,raw,privateKey).toString('base64url')};
 const initial={closeAutomation:{mandateV1:{mandateDigest:b.mandateDigest,commitment:env.EA_CLOSE_BATCH_COMMITMENT_SHA256,batch:null,deployment:null,revoked:false}}};let state=empty?{}:structuredClone(initial),events=[],count=0,reserved=false,sealed=false,revoked=false;
 const read=async()=>structuredClone(state),update=async fn=>{const next=structuredClone(state);if(await fn(next)!==false)state=next;return structuredClone(state)};
 const ledger=async({phase})=>{events.push(phase);if(phase==='revoke'){revoked=true;return}if(phase==='reserve'){assert(!reserved&&!revoked);reserved=true;return}if(phase==='seal'){assert(reserved&&!sealed&&!revoked);sealed=true;return}throw Error('Unknown phase')};
 const provider=async()=>{count++;events.push('provider');return {status:'SIMULATED_PROVIDER_RETURN',noCharge:true}};
 return {args:{env,context,input:{command:'bind',slot:0,envelope},read,update,ledger,portalSlug:'fictional'},provider,events,count:()=>count,reset:()=>{state=structuredClone(initial)},read,getRevoked:()=>revoked};
}
test('missing external owner gate blocks actual routine before provider or state mutation',async()=>{const f=fixture();delete f.args.ledger;await assert.rejects(runRoutine(f.args,f.provider));assert.equal(f.count(),0);assert.equal((await f.read()).closeAutomation.mandateV1.batch,null)});
test('external reservation refusal blocks actual routine',async()=>{const f=fixture();f.args.ledger=async()=>{throw Error('held')};await assert.rejects(runRoutine(f.args,f.provider));assert.equal(f.count(),0);assert.equal((await f.read()).closeAutomation.mandateV1.batch,null)});
test('actual routine reserves before provider, seals after; reset DB cannot replay',async()=>{const f=fixture();const result=await runRoutine(f.args,f.provider);assert.equal(result.releaseAuthorized,false);assert.deepEqual(f.events,['reserve','provider','seal']);f.reset();await assert.rejects(runRoutine(f.args,f.provider));assert.equal(f.count(),1)});
test('missing seal withholds actual provider result and cannot repeat after reset',async()=>{const f=fixture();const base=f.args.ledger;f.args.ledger=async v=>{if(v.phase==='seal')throw Error('lost');return base(v)};await assert.rejects(runRoutine(f.args,f.provider));f.reset();await assert.rejects(runRoutine(f.args,f.provider));assert.equal(f.count(),1)});
test('signed expired grant may revoke the gate but may never invoke provider',async()=>{const f=fixture(true);await assert.rejects(runRoutine(f.args,f.provider));assert.equal(f.count(),0);f.args.input.command='revoke';const r=await runRoutine(f.args,f.provider);assert.equal(r.status,'BATCH_REVOKED');assert.equal(f.getRevoked(),true);assert.equal(f.count(),0);assert.equal((await f.read()).closeAutomation.mandateV1.revoked,true)});

test('only independently obtained grant may create the local operational mirror',async()=>{
 const denied=fixture(false,true);await assert.rejects(runRoutine(denied.args,denied.provider));assert.equal(denied.count(),0);
 const admitted=fixture(false,true);admitted.args.mirrorEnrollmentAllowed=true;
 await runRoutine(admitted.args,admitted.provider);assert.equal(admitted.count(),1);const r=await admitted.read();assert(r.closeAutomation.mandateV1.batch);
});
