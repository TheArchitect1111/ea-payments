import {createHash} from 'node:crypto';
const ENDPOINT='https://ea-guard-review-pilot.brickmail1.workers.dev/close-ledger';
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const requireOk=ok=>{if(!ok)throw Object.assign(new Error('CLOSE_OWNER_LEDGER_HELD'),{code:'CLOSE_OWNER_LEDGER_HELD',status:409});};
// No database-configured endpoint or credential. Vercel's short-lived request
// token is independently checked against the exact owner, project and deployment.
export function createCloseOwnerLedger(oidcToken,fetcher=fetch){
 return async function ledger({phase,grant,input,result}){
   requireOk(typeof oidcToken==='string'&&oidcToken.length<16000&&oidcToken.split('.').length===3);
   const body={phase,action:input.command==='revoke'?'bind':input.command,slot:input.slot,envelope:input.envelope,
     ...(phase==='seal'?{evidenceDigest:digest(result)}:{})};
   const response=await fetcher(ENDPOINT,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),
     headers:{'Content-Type':'application/json',Authorization:'Bearer '+oidcToken},body:JSON.stringify(body)});
   requireOk(response.ok);const proof=await response.json();
   const expected=phase==='reserve'?'RESERVED':phase==='seal'?'SEALED':'REVOKED';
   requireOk(proof.status===expected&&proof.batch===grant.batch&&proof.commitment===grant.commitment&&
     proof.deploymentId===grant.deployment&&proof.requestId===grant.requestId&&proof.action===body.action&&
     proof.productionAuthorized===false&&proof.commercialAcceptance===false&&proof.deliveryEnabled===false);
   return proof;
 };
}

// Server-side fetch from owner-controlled authority; browser never receives
// its OIDC token. Independent signature validation still happens in runRoutine.
export async function requestCloseOwnerEnvelope(oidcToken,command,fetcher=fetch){
 requireOk(typeof oidcToken==='string'&&oidcToken.length<16000&&oidcToken.split('.').length===3);
 const response=await fetcher('https://ea-guard-review-pilot.brickmail1.workers.dev/close-issue',{
  method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),
  headers:{'Content-Type':'application/json',Authorization:'Bearer '+oidcToken},
  body:JSON.stringify({purpose:command==='revoke'?'revoke':'routine'})});
 requireOk(response.ok);const p=await response.json();
 requireOk(p.productionAuthorized===false&&p.deliveryEnabled===false&&p.technicalDecision==='NOT_ISSUED_BY_THIS_ENDPOINT'&&
  typeof p.envelope?.payload==='string'&&typeof p.envelope?.signature==='string'&&
  typeof p.mirrorEnrollmentAllowed==='boolean'&&p.deploymentId===process.env.VERCEL_DEPLOYMENT_ID&&p.commitment===process.env.EA_CLOSE_BATCH_COMMITMENT_SHA256);
 return {envelope:p.envelope,mirrorEnrollmentAllowed:p.mirrorEnrollmentAllowed};
}
