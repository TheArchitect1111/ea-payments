import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,createHash,randomUUID} from 'node:crypto';
import {authorize,hash,standingPolicyDigest,standingBatchCommitment} from '../lib/run6/scope.mjs';
import {STANDING_KIND,selectStandingScope} from '../lib/run6/standing-sandbox-policy.mjs';
import {readCheckoutScope,checkoutBody} from '../lib/run6/storefront-checkout-client.mjs';
const {publicKey,privateKey}=generateKeyPairSync('ed25519');
const release={branch:'ea/dual-launch-integration-20261215',commit:'a'.repeat(40),tree:'b'.repeat(40),deployment:'dpl_Fixture',origin:'https://ea-payments-fixture-the-architects-projects-cc813778.vercel.app'};
const now=Date.now(),expires=new Date(now+60000).toISOString(),account='acct_Fixture1234';
function run(){
 const order={requestId:randomUUID(),offering:'brand-identity',amount:100,inputs:[]};
 const base={requestId:order.requestId,offering:order.offering,amount:order.amount};
 return {scope:'653-disposable-preview',lane:'payment',mode:'provider',release,operator:'executor',approver:'policy-owner',
  tenant:'alpha',expires,marker:'ea653-'+randomUUID(),disposable:true,production:false,externalDelivery:false,sinkOnly:true,
  checkout:'approved-test-only',privateDispatch:true,refund:true,identityMode:'run6-payment-mfa-v1',identityRole:'sandbox-payment-operator',
  readerRole:'sandbox-payment-reader',subjectHash:hash('subject'),sessions:{writer:hash('writer'),reader:hash('reader'),foreign:hash('foreign')},
  review:{testAccount:account,fixtureSha256:hash('fixture'),costCeilingCents:100,install:'fixture',backup:'fixture',restore:'fixture',sink:'fixture',cleanupPlan:'fixture',webhookDestination:'fixture'},
  order,inputsHash:hash(order.inputs),orderHash:hash([order.requestId,order.offering,order.amount]),
  requests:[hash({...base,action:'checkout',inputs:order.inputs}),...['delivery','status','refund'].map(action=>hash({...base,action}))]};
}
function policy(){return {kind:STANDING_KIND,version:1,policyDigest:standingPolicyDigest,provider:'stripe-test',release,operator:'executor',approver:'policy-owner',
 issuedAt:new Date(now-1000).toISOString(),expires,production:false,externalDelivery:false,sinkOnly:true,disposable:true,testAccountId:account,totalTestCents:200,runs:[run(),run()]};}
const keys=['EA_SANDBOX_ISSUER_PUBLIC_KEY','EA_SANDBOX_ISSUER_SHA256','EA_RUN6_APPROVAL_PUBLIC_KEY','EA_RUN6_STANDING_SANDBOX_POLICY_ENABLED','EA_RUN6_STANDING_SANDBOX_POLICY_SHA256','EA_RUN6_STANDING_SANDBOX_BATCH_SHA256','EA_RUN6_APPROVED_TEST_ACCOUNT_ID','VERCEL','VERCEL_ENV','VERCEL_TARGET_ENV','VERCEL_URL','VERCEL_GIT_COMMIT_REF','VERCEL_GIT_COMMIT_SHA','VERCEL_DEPLOYMENT_ID'];
function envelope(p,id=p.runs[0].order.requestId){
 const raw=Buffer.from(JSON.stringify(p));
 delete process.env.EA_RUN6_APPROVAL_PUBLIC_KEY;
 process.env.EA_SANDBOX_ISSUER_SHA256=createHash('sha256').update(publicKey.export({type:'spki',format:'der'})).digest('hex');
 process.env.EA_SANDBOX_ISSUER_PUBLIC_KEY=publicKey.export({type:'spki',format:'pem'});
 process.env.EA_RUN6_STANDING_SANDBOX_POLICY_ENABLED='1';process.env.EA_RUN6_STANDING_SANDBOX_POLICY_SHA256=standingPolicyDigest;
 process.env.EA_RUN6_STANDING_SANDBOX_BATCH_SHA256=standingBatchCommitment(p);
 process.env.EA_RUN6_APPROVED_TEST_ACCOUNT_ID=account;process.env.VERCEL='1';process.env.VERCEL_ENV='preview';process.env.VERCEL_TARGET_ENV='preview';
 process.env.VERCEL_URL=new URL(release.origin).host;process.env.VERCEL_GIT_COMMIT_REF=release.branch;process.env.VERCEL_GIT_COMMIT_SHA=release.commit;process.env.VERCEL_DEPLOYMENT_ID=release.deployment;
 return {payload:raw.toString('base64url'),signature:sign(null,raw,privateKey).toString('base64url'),requestId:id};
}
function isolated(fn){return ()=>{const before=Object.fromEntries(keys.map(k=>[k,process.env[k]]));try{return fn()}finally{for(const k of keys)if(before[k]===undefined)delete process.env[k];else process.env[k]=before[k];}}}
test('one signed exact policy authorizes two distinct immutable synthetic orders through existing server and browser boundary',isolated(()=>{
 const p=policy(),e=envelope(p);
 for(const s of p.runs){
  const input={...e,requestId:s.order.requestId};
  const result=authorize(input,'payment',release);
  assert.deepEqual(result.order,s.order);
  assert.equal(result.standingPolicy.testAccountId,account);
  assert.deepEqual(checkoutBody(readCheckoutScope(input,release,'brand-identity'),'checkout'),checkoutBody(s,'checkout'));
  assert.deepEqual(authorize(input,'payment',release),result); // same immutable ID, not a new checkout.
 }
 assert.throws(()=>authorize({...e,requestId:randomUUID()},'payment',release));
}));
test('pin removal, wrong account, live target, stale deployment, expiry and non-payment lane are denied',isolated(()=>{
 const p=policy(),e=envelope(p);
 for(const [key,value] of [['EA_RUN6_STANDING_SANDBOX_POLICY_ENABLED','0'],['EA_RUN6_STANDING_SANDBOX_POLICY_SHA256','f'.repeat(64)],['EA_RUN6_APPROVED_TEST_ACCOUNT_ID','acct_Foreign123'],['VERCEL_ENV','production'],['VERCEL_TARGET_ENV','production']]){
  envelope(p);process.env[key]=value;assert.throws(()=>authorize(e,'payment',release));
 }
 envelope(p);assert.throws(()=>authorize(e,'payment',{...release,deployment:'dpl_Other'}));
 assert.throws(()=>authorize(e,'booking',release));assert.throws(()=>selectStandingScope(p,e.requestId,release,Date.parse(expires)));
}));
test('scope changes, extra spend, repeated IDs, role collapse, unapproved requests and signature tampering fail closed',isolated(()=>{
 const edits=[p=>p.runs[0].order.amount++,p=>p.runs[0].requests[0]='f'.repeat(64),p=>p.runs[1].order.requestId=p.runs[0].order.requestId,
 p=>p.runs[1].marker=p.runs[0].marker,p=>p.runs[0].production=true,p=>p.runs[0].externalDelivery=true,
 p=>p.runs[0].sessions.reader=p.runs[0].sessions.writer,p=>p.totalTestCents++,p=>p.approver=p.operator,p=>p.expires=new Date(now+7200000).toISOString()];
 for(const edit of edits){const p=policy();edit(p);const e=envelope(p);assert.throws(()=>authorize(e,'payment',release));}
 const p=policy(),e=envelope(p),raw=Buffer.from(e.payload,'base64url');
 assert.throws(()=>authorize({...e,payload:Buffer.concat([raw,Buffer.from(' ')]).toString('base64url')},'payment',release));
}));
test('existing single-scope signed authorization is preserved without standing policy configuration',isolated(()=>{
 const s=run(),raw=Buffer.from(JSON.stringify(s));process.env.EA_RUN6_APPROVAL_PUBLIC_KEY=publicKey.export({type:'spki',format:'pem'});
 delete process.env.EA_RUN6_STANDING_SANDBOX_POLICY_ENABLED;
 assert.deepEqual(authorize({payload:raw.toString('base64url'),signature:sign(null,raw,privateKey).toString('base64url')},'payment',release),s);
}));

test('predeployment static pin remains valid for a separately signed post-deployment batch; stale signed coordinates and altered policy digest deny',isolated(()=>{
 const p=policy(),e=envelope(p),pin=process.env.EA_RUN6_STANDING_SANDBOX_POLICY_SHA256;
 const next={...release,deployment:'dpl_NextFixture',origin:'https://ea-payments-nextfixture-the-architects-projects-cc813778.vercel.app'};
 const q=structuredClone(p);q.release=next;for(const s of q.runs)s.release=next;
 const raw=Buffer.from(JSON.stringify(q));
 const grant={payload:raw.toString('base64url'),signature:sign(null,raw,privateKey).toString('base64url'),requestId:q.runs[0].order.requestId};
 process.env.VERCEL_URL=new URL(next.origin).host;process.env.VERCEL_DEPLOYMENT_ID=next.deployment;
 assert.equal(process.env.EA_RUN6_STANDING_SANDBOX_POLICY_SHA256,pin);
 assert.equal(authorize(grant,'payment',next).standingPolicy.policyDigest,pin);
 // Even an issuer-signed new order is not in the owner's pinned batch.
 const different=policy();different.release=next;for(const s of different.runs)s.release=next;
 const extra=Buffer.from(JSON.stringify(different));
 assert.throws(()=>authorize({payload:extra.toString('base64url'),signature:sign(null,extra,privateKey).toString('base64url'),requestId:different.runs[0].order.requestId},'payment',next));
 assert.throws(()=>authorize(e,'payment',release));assert.throws(()=>authorize(e,'payment',next));
 q.policyDigest='f'.repeat(64);const tampered=Buffer.from(JSON.stringify(q));
 assert.throws(()=>authorize({...grant,payload:tampered.toString('base64url'),signature:sign(null,tampered,privateKey).toString('base64url')},'payment',next));
}));
