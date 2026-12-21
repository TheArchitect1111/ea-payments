// Shared pure parser for a single policy approval covering a bounded set of exact
// synthetic payment runs. The browser is untrusted; server signature and activation
// checks remain mandatory. No credential, issuer or human-review decision is minted.
export const STANDING_KIND='ea-routine-sandbox-batch-v1';
// Only immutable policy limits are pinned before deployment. The institutional
// issuer signs the exact deployment, sessions, orders and expiry afterwards.
export const standingLimits=Object.freeze({
 kind:STANDING_KIND,version:1,branch:'ea/dual-launch-integration-20261215',
 provider:'stripe-test',offering:'brand-identity',amountCents:100,
 maxRuns:3,maxSeconds:3600,production:false,externalDelivery:false,sinkOnly:true,
 disposable:true,privateDispatch:true,refund:true,identityMode:'run6-payment-mfa-v1'
});
const hex=/^[a-f0-9]{64}$/;
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const account=/^acct_[A-Za-z0-9]{8,}$/;
const exact=(a,b,keys)=>keys.every(k=>a?.[k]===b?.[k]);
const required=(ok)=>{if(!ok)throw Error('STANDING_SANDBOX_POLICY_DENIED');};
const actor=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=254;
const time=v=>typeof v==='string'&&v.endsWith('Z')?Date.parse(v):NaN;
const releaseKeys=['branch','commit','tree','deployment','origin'];
export function selectStandingScope(policy,selection,release,now=Date.now()){
 required(policy?.kind===STANDING_KIND&&policy.version===1&&policy.production===false&&
  policy.externalDelivery===false&&policy.sinkOnly===true&&policy.disposable===true&&
  policy.provider==='stripe-test'&&account.test(policy.testAccountId??'')&&
  actor(policy.operator)&&actor(policy.approver)&&policy.operator.toLowerCase()!==policy.approver.toLowerCase()&&
  exact(policy.release,release,releaseKeys.filter(k=>k!=='tree'||release.tree!==undefined))&&
  /^[a-f0-9]{40}$/.test(policy.release?.tree??'')&&
  policy.release?.branch===standingLimits.branch&&
  /^https:\/\/ea-payments-[a-z0-9]+-the-architects-projects-cc813778\.vercel\.app$/.test(policy.release?.origin??'')&&
  /^[a-f0-9]{40}$/.test(policy.release?.commit??'')&&/^dpl_[a-zA-Z0-9]+$/.test(policy.release?.deployment??''));
 const start=time(policy.issuedAt),end=time(policy.expires);
 required(Number.isFinite(start)&&Number.isFinite(end)&&start<=now&&now<end&&end-start<=standingLimits.maxSeconds*1000);
 const runs=policy.runs;
 required(Array.isArray(runs)&&runs.length>=1&&runs.length<=standingLimits.maxRuns&&
  Number.isSafeInteger(policy.totalTestCents)&&policy.totalTestCents===runs.length*standingLimits.amountCents);
 const ids=new Set(),markers=new Set();
 for(const s of runs){
  const o=s?.order;
  required(s?.scope==='653-disposable-preview'&&s.lane==='payment'&&s.mode==='provider'&&
   s.disposable===true&&s.production===false&&s.externalDelivery===false&&s.sinkOnly===true&&
   s.checkout==='approved-test-only'&&s.privateDispatch===true&&s.refund===true&&
   s.identityMode==='run6-payment-mfa-v1'&&s.identityRole==='sandbox-payment-operator'&&s.readerRole==='sandbox-payment-reader'&&
   ['alpha','beta'].includes(s.tenant)&&exact(s,policy,['operator','approver'])&&exact(s.release,policy.release,releaseKeys)&&
   time(s.expires)>now&&time(s.expires)<=end&&/^ea653-[a-z0-9-]{8,60}$/.test(s.marker??'')&&
   hex.test(s.subjectHash??'')&&['writer','reader','foreign'].every(k=>hex.test(s.sessions?.[k]??''))&&
   new Set([s.sessions.writer,s.sessions.reader,s.sessions.foreign]).size===3&&
   s.review?.testAccount===policy.testAccountId&&hex.test(s.review?.fixtureSha256??'')&&
   s.review?.costCeilingCents===standingLimits.amountCents&&['install','backup','restore','sink','cleanupPlan','webhookDestination'].every(k=>actor(s.review?.[k]))&&
   o?.offering===standingLimits.offering&&o.amount===standingLimits.amountCents&&uuid.test(o.requestId??'')&&Array.isArray(o.inputs)&&
   hex.test(s.inputsHash??'')&&hex.test(s.orderHash??'')&&Array.isArray(s.requests)&&s.requests.length===4&&
   s.requests.every(x=>hex.test(x))&&new Set(s.requests).size===4&&!ids.has(o.requestId)&&!markers.has(s.marker));
  ids.add(o.requestId);markers.add(s.marker);
 }
 required(typeof selection==='string'&&ids.has(selection));
 return runs.find(s=>s.order.requestId===selection);
}
