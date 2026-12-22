import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {limits,sha,policyDigest,authorizeCloseBatch,baselineDigest,closeBatchCommitment} from '../lib/run6/close-sandbox-policy.mjs';

const {publicKey,privateKey}=generateKeyPairSync('ed25519');
export function fixture(){
 const now=Math.floor(Date.now()/1000),email='operator@example.invalid';
 const context={actor:{email},organizationId:limits.tenant};
 const env={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:limits.branch,
   VERCEL_URL:'ea-payments-fixture-the-architects-projects-cc813778.vercel.app',
   VERCEL_GIT_COMMIT_SHA:'a'.repeat(40),VERCEL_DEPLOYMENT_ID:'dpl_test',
   EA_FACTORY_PREVIEW_STORAGE:'1',EA_CLOSE_TEST_COMMISSIONING_ENABLED:'1',
   EA_CLOSE_AUTOMATION_ENABLED:'1',EA_CLOSE_AUTOMATION_POLICY_SHA256:policyDigest,
   EA_CLIENT_FIRST_PILOT_TENANT:limits.tenant,EA_CLIENT_FIRST_PILOT_PREPARER_EMAIL:email,
   EA_CLOSE_APPROVED_TEST_ACCOUNT_ID:'acct_fixtureABCD',EA_CLOSE_OPERATIONS_SHA256:sha('fixture'),
   EA_SANDBOX_ISSUER_SHA256:sha(publicKey.export({type:'spki',format:'der'})),EA_SANDBOX_ISSUER_PUBLIC_KEY:publicKey.export({type:'spki',format:'pem'})};
 const b={kind:limits.kind,mandateDigest:sha('mandate'),policyDigest,operationsDigest:env.EA_CLOSE_OPERATIONS_SHA256,
   release:{repository:limits.repository,branch:limits.branch,commitSha:env.VERCEL_GIT_COMMIT_SHA,
    deploymentId:env.VERCEL_DEPLOYMENT_ID,deploymentUrl:'https://'+env.VERCEL_URL},
   operatorHash:sha(email),testAccountId:env.EA_CLOSE_APPROVED_TEST_ACCOUNT_ID,issued:now-10,
   expires:now+600,requestIds:['b'.repeat(32),'c'.repeat(32)]};
 env.EA_CLOSE_MANDATE_SHA256=b.mandateDigest;
 env.EA_CLOSE_BATCH_COMMITMENT_SHA256=closeBatchCommitment(b);
 const args=(changes={})=>{
   const raw=Buffer.from(JSON.stringify({...b,...changes}));
   return {env,context,slot:0,envelope:{payload:raw.toString('base64url'),signature:sign(null,raw,privateKey).toString('base64url')}};
 };
 return {b,args,context};
}
test('one policy permits only the enumerated synthetic slots, never acceptance',()=>{
 const {args}=fixture(),x=args(),first=authorizeCloseBatch(x),second=authorizeCloseBatch({...x,slot:1});
 assert.equal(first.batch,second.batch);assert.notEqual(first.requestId,second.requestId);
 assert.throws(()=>authorizeCloseBatch({...x,slot:2}));
 for(const k of ['independentAcceptance','production','externalDelivery','releaseAuthorized','commercialCommitment'])
   assert.equal(limits[k],false);
});
test('deny wrong operator, tenant, host, key, pins, disabled and production',()=>{
 const {args}=fixture(),x=args();
 for(const [key,value] of Object.entries({VERCEL_ENV:'production',VERCEL_TARGET_ENV:'production',
   VERCEL_GIT_COMMIT_REF:'master',VERCEL_DEPLOYMENT_ID:'dpl_foreign',VERCEL_GIT_COMMIT_SHA:'f'.repeat(40),
   VERCEL_URL:'elsewhere.vercel.app',EA_CLOSE_AUTOMATION_ENABLED:'0',EA_FACTORY_PREVIEW_STORAGE:'0',
   EA_CLOSE_AUTOMATION_POLICY_SHA256:'',EA_CLOSE_OPERATIONS_SHA256:sha('changed'),
   EA_CLOSE_APPROVED_TEST_ACCOUNT_ID:'acct_abcdefgh',EA_SANDBOX_ISSUER_PUBLIC_KEY:''}))
   assert.throws(()=>authorizeCloseBatch({...x,env:{...x.env,[key]:value}}));
 for(const c of [{organizationId:'other'},{actor:{email:'foreign@example.invalid'}}])
   assert.throws(()=>authorizeCloseBatch({...x,context:{...x.context,...c}}));
 assert.throws(()=>authorizeCloseBatch({...x,envelope:{...x.envelope,signature:'bad'}}));
});
test('deny even signed scope escalation, expired windows, duplicates and oversized batches',()=>{
 const {args,b}=fixture();
 for(const changes of [{production:true},{independentAcceptance:true},{amountCents:1},{kind:'ea-routine-sandbox-batch-v1'},
   {expires:b.issued+3601},{expires:b.issued+1},{issued:b.issued+90},{requestIds:[]},
   {requestIds:[...b.requestIds,...b.requestIds]},{requestIds:[b.requestIds[0],b.requestIds[0]]}])
   assert.throws(()=>authorizeCloseBatch(args(changes)));
});
test('Central Operations baseline cannot confer release or use foreign task evidence',()=>{
 const c={version:1,assignmentId:'baseline-check',status:'verified',releaseAuthorized:false,
  manifestDigest:sha('assignment'),sourceCommit:'c'.repeat(40),tasks:{}};
 for(const k of ['framework','execution','review'])c.tasks[k]={status:'passed',evidence:[{passed:true,sourceCommit:c.sourceCommit,digest:sha(k)}]};
 assert.equal(baselineDigest(JSON.stringify(c)),sha(JSON.stringify(c)));
 assert.throws(()=>baselineDigest(JSON.stringify({...c,releaseAuthorized:true})));
 assert.throws(()=>baselineDigest(JSON.stringify({...c,sourceCommit:'a'.repeat(40)})));
});

test('legacy reviewer authority cannot substitute for a delegated routine issuer',()=>{
 const x=fixture().args();
 const key=x.env.EA_SANDBOX_ISSUER_PUBLIC_KEY;
 for(const settings of [{EA_SANDBOX_ISSUER_SHA256:''},{EA_RUN6_APPROVAL_PUBLIC_KEY:key},
  {EA_STACK_REVIEW_PUBLIC_KEY:key},{EA_RUN6_APPROVAL_PUBLIC_KEY:key,EA_SANDBOX_ISSUER_PUBLIC_KEY:''}])
   assert.throws(()=>authorizeCloseBatch({...x,env:{...x.env,...settings}}));
});

test('even institutional signatures cannot expand or substitute the precommitted mandate batch',()=>{
 const {args,b}=fixture();
 for(const change of [{requestIds:[...b.requestIds,'d'.repeat(32)]},{requestIds:[...b.requestIds].reverse()},
   {mandateDigest:sha('foreign mandate')}])assert.throws(()=>authorizeCloseBatch(args(change)));
 const x=args();assert.throws(()=>authorizeCloseBatch({...x,env:{...x.env,EA_CLOSE_BATCH_COMMITMENT_SHA256:''}}));
 assert.equal(authorizeCloseBatch(x).commitment,closeBatchCommitment(b));
});
