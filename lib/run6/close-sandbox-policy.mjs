import {routineIssuer} from './routine-issuer.mjs';
import {createHash,verify} from 'node:crypto';
import {validateEACPReleaseBinding} from '../eacp-marketing-review.mjs';

export const sha=value=>createHash('sha256').update(value).digest('hex');
export const limits=Object.freeze({
 kind:'ea-close-routine-synthetic-v1',branch:'ea/close-settlement-rehearsal-20261221',
 repository:'TheArchitect1111/ea-payments',tenant:'org_preview_ea-factory-synthetic',
 provider:'stripe-test',fixture:'website-handoff-v1',currency:'usd',amountCents:50000,
 maxRuns:3,maxSeconds:3600,sinkOnly:true,externalDelivery:false,production:false,
 commercialCommitment:false,independentAcceptance:false,releaseAuthorized:false
});
export const policyDigest=sha(JSON.stringify(limits));
const hex=/^[a-f0-9]{64}$/;
// Explicit order. Deployment ID/origin do not exist at commitment time.
export function closeBatchCommitment(b){
 return sha(JSON.stringify([b.kind,b.mandateDigest,b.policyDigest,b.operationsDigest,
   b.release?.repository,b.release?.branch,b.release?.commitSha,b.operatorHash,b.testAccountId,b.requestIds]));
}
function requirePolicy(ok){
 if(!ok)throw Object.assign(new Error('CLOSE_AUTOMATION_DENIED'),{code:'CLOSE_AUTOMATION_DENIED',status:403});
}
export function baselineDigest(bytes){
 const c=JSON.parse(bytes);
 requirePolicy(c.version===1&&c.assignmentId==='baseline-check'&&c.status==='verified'&&
   c.releaseAuthorized===false&&hex.test(c.manifestDigest)&&/^[a-f0-9]{40}$/.test(c.sourceCommit)&&
   ['framework','execution','review'].every(k=>c.tasks?.[k]?.status==='passed'&&c.tasks[k].evidence?.some(e=>e.passed===true&&e.sourceCommit===c.sourceCommit&&hex.test(e.digest))));
 return sha(bytes);
}

// One issuer signature binds all actions and slots on one immutable deployment.
// The protected environment pins static limits before deployment. A deployment
// ID and host only exist afterwards, so they belong in the signed batch.
export function authorizeCloseBatch({env,context,envelope,slot,revokeOnly=false}){
 const release={repository:limits.repository,branch:env.VERCEL_GIT_COMMIT_REF,
   commitSha:env.VERCEL_GIT_COMMIT_SHA,deploymentId:env.VERCEL_DEPLOYMENT_ID,
   deploymentUrl:'https://'+env.VERCEL_URL};
 const actor=context?.actor?.email?.trim().toLowerCase();
 requirePolicy(env.VERCEL==='1'&&env.VERCEL_ENV==='preview'&&(env.VERCEL_TARGET_ENV??'preview')==='preview'&&
   env.EA_FACTORY_PREVIEW_STORAGE==='1'&&env.EA_CLOSE_TEST_COMMISSIONING_ENABLED==='1'&&
   env.EA_CLOSE_AUTOMATION_ENABLED==='1'&&env.EA_CLOSE_AUTOMATION_POLICY_SHA256===policyDigest&&
   env.EA_CLIENT_FIRST_PILOT_TENANT===limits.tenant&&context?.organizationId===limits.tenant&&
   actor&&actor===env.EA_CLIENT_FIRST_PILOT_PREPARER_EMAIL?.trim().toLowerCase()&&
   release.branch===limits.branch&&validateEACPReleaseBinding(release).length===0&&
   /^dpl_[a-zA-Z0-9]+$/.test(release.deploymentId)&&
   /^ea-payments-[a-z0-9]+-the-architects-projects-cc813778\.vercel\.app$/.test(env.VERCEL_URL)&&
   /^acct_[A-Za-z0-9]{8,}$/.test(env.EA_CLOSE_APPROVED_TEST_ACCOUNT_ID)&&
   hex.test(env.EA_CLOSE_OPERATIONS_SHA256)&&hex.test(env.EA_CLOSE_MANDATE_SHA256)&&
   hex.test(env.EA_CLOSE_BATCH_COMMITMENT_SHA256));
 const key=routineIssuer(env);
 const raw=Buffer.from(envelope.payload,'base64url');
 requirePolicy(key.asymmetricKeyType==='ed25519'&&raw.length<=4096&&raw.toString('base64url')===envelope.payload&&
   verify(null,raw,key,Buffer.from(envelope.signature,'base64url')));
 const b=JSON.parse(raw);
 const fields=['kind','mandateDigest','policyDigest','operationsDigest','release','operatorHash','testAccountId','issued','expires','requestIds'];
 requirePolicy(Object.keys(b).sort().join()===fields.sort().join()&&b.kind===limits.kind&&
   b.mandateDigest===env.EA_CLOSE_MANDATE_SHA256&&b.policyDigest===policyDigest&&b.operationsDigest===env.EA_CLOSE_OPERATIONS_SHA256&&
   b.operatorHash===sha(actor)&&b.testAccountId===env.EA_CLOSE_APPROVED_TEST_ACCOUNT_ID&&
   Object.keys(b.release).length===Object.keys(release).length&&Object.entries(release).every(([k,v])=>b.release[k]===v)&&
   Array.isArray(b.requestIds)&&b.requestIds.length>=1&&b.requestIds.length<=limits.maxRuns&&
   b.requestIds.every(id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id))&&
   new Set(b.requestIds).size===b.requestIds.length&&Number.isInteger(slot)&&slot>=0&&slot<b.requestIds.length);
 const active=()=>{const now=Math.floor(Date.now()/1000);
   requirePolicy(Number.isSafeInteger(b.issued)&&Number.isSafeInteger(b.expires)&&b.issued<=now&&
     now<b.expires&&b.expires-b.issued<=limits.maxSeconds);};
 if(revokeOnly){
   const now=Math.floor(Date.now()/1000);
   requirePolicy(Number.isSafeInteger(b.issued)&&Number.isSafeInteger(b.expires)&&b.issued<=now&&
     b.issued<b.expires&&b.expires-b.issued<=limits.maxSeconds);
 }else active();
 const commitment=closeBatchCommitment(b);
 requirePolicy(commitment===env.EA_CLOSE_BATCH_COMMITMENT_SHA256);
 return Object.freeze({active,mandateDigest:b.mandateDigest,commitment,operator:actor,tenant:limits.tenant,host:env.VERCEL_URL,
   account:b.testAccountId,batch:sha(raw),requestId:b.requestIds[slot],expires:b.expires,
   operationsDigest:b.operationsDigest,policyDigest,commit:release.commitSha,deployment:release.deploymentId});
}
