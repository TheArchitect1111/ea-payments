import {routineIssuer} from './routine-issuer.mjs';
import assert from 'node:assert/strict';
import {verify,createPublicKey,createHash} from 'node:crypto';
import {STANDING_KIND,standingLimits,selectStandingScope} from './standing-sandbox-policy.mjs';
export const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const standingPolicyDigest=hash(standingLimits);
// Preserve the original one-batch ceiling without pinning values which only
// exist after deployment (host, deployment ID, MFA sessions, issuance time).
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
export function standingBatchCommitment(p){
 return hash(canonical({kind:p.kind,policyDigest:p.policyDigest,testAccountId:p.testAccountId,
  operator:p.operator,approver:p.approver,totalTestCents:p.totalTestCents,
  release:{branch:p.release.branch,commit:p.release.commit,tree:p.release.tree},
  runs:p.runs.map(s=>({tenant:s.tenant,subjectHash:s.subjectHash,marker:s.marker,order:s.order,
   inputsHash:s.inputsHash,orderHash:s.orderHash,requests:s.requests,review:s.review}))}));
}
export const orgFor=t=>({alpha:'recEaFactoryPreviewAlpha',beta:'recEaFactoryPreviewBeta'})[t];
export function authorize(envelope,lane,release){
 const raw=Buffer.from(envelope.payload,'base64url');
 const payload=JSON.parse(raw);
 const key=payload?.kind===STANDING_KIND?routineIssuer(process.env):createPublicKey(process.env.EA_RUN6_APPROVAL_PUBLIC_KEY||'');
 assert.equal(key.asymmetricKeyType,'ed25519');
 assert(verify(null,raw,key,Buffer.from(envelope.signature,'base64url')));
 let s=payload;
 if(payload.kind===STANDING_KIND){
  assert.equal(lane,'payment');
  // Activation comes from the protected runtime, never from the executor's envelope.
  assert.equal(process.env.EA_RUN6_STANDING_SANDBOX_POLICY_ENABLED,'1');
  assert.equal(process.env.VERCEL,'1');
  assert.equal(process.env.VERCEL_ENV,'preview');
  assert.equal(process.env.VERCEL_TARGET_ENV??'preview','preview');
  assert.equal(standingPolicyDigest,process.env.EA_RUN6_STANDING_SANDBOX_POLICY_SHA256);
  assert.equal(payload.policyDigest,standingPolicyDigest);
  // The actual immutable runtime, not a supplied release object, is authoritative.
  const actual=preview();
  for(const k of ['branch','commit','deployment','origin'])assert.equal(release[k],actual[k]);
  assert.equal(actual.branch,standingLimits.branch);
  assert.equal(payload.testAccountId,process.env.EA_RUN6_APPROVED_TEST_ACCOUNT_ID);
  s=selectStandingScope(payload,envelope.requestId,release);
  assert.equal(standingBatchCommitment(payload),process.env.EA_RUN6_STANDING_SANDBOX_BATCH_SHA256);
  const o=s.order,base={requestId:o.requestId,offering:o.offering,amount:o.amount};
  assert.equal(s.inputsHash,hash(o.inputs));
  assert.equal(s.orderHash,hash([o.requestId,o.offering,o.amount]));
  assert.deepEqual([...s.requests].sort(),[hash({...base,action:'checkout',inputs:o.inputs}),...['delivery','status','refund'].map(action=>hash({...base,action}))].sort());
  // Server-side provenance is additive; old independently signed scopes still work unchanged.
  s={...s,standingPolicy:{testAccountId:payload.testAccountId,sha256:createHash('sha256').update(raw).digest('hex'),policyDigest:standingPolicyDigest}};
 }
 assert.equal(s.scope,'653-disposable-preview');assert.equal(s.lane,lane);
 if(release.tree)assert.deepEqual(s.release,release);
 else {assert.match(s.release.tree,/^[a-f0-9]{40}$/);for(const k of ['branch','deployment','origin','commit'])assert.equal(s.release[k],release[k]);}
 assert(['alpha','beta'].includes(s.tenant));
 assert.equal(s.disposable,true);assert.equal(s.production,false);
 assert.equal(s.externalDelivery,false);assert.equal(s.sinkOnly,true);
 assert(typeof s.operator==='string'&&s.operator.trim()&&typeof s.approver==='string'&&s.approver.trim());
 assert.notEqual(s.operator.trim().toLowerCase(),s.approver.trim().toLowerCase());
 assert(Date.parse(s.expires)>Date.now());assert.match(s.marker,/^ea653-[a-z0-9-]{8,60}$/);
 return s;
}
export function preview(){
 const env=process.env;
 assert.equal(env.VERCEL_ENV,'preview');assert.equal(env.VERCEL_TARGET_ENV??'preview','preview');
 const r={origin:'https://'+env.VERCEL_URL,commit:env.VERCEL_GIT_COMMIT_SHA,deployment:env.VERCEL_DEPLOYMENT_ID,branch:env.VERCEL_GIT_COMMIT_REF};
 assert.match(r.origin,/^https:\/\/ea-payments-[a-z0-9]+-the-architects-projects-cc813778\.vercel\.app$/);
 assert.match(r.commit,/^[a-f0-9]{40}$/);assert.match(r.branch,/^ea\/[a-zA-Z0-9._/-]+$/);
 assert.match(r.deployment,/^dpl_[A-Za-z0-9]+$/);
 return r;
}
