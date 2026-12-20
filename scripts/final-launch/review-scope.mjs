/** Issue 653. Offline only. Never signs, enrolls, or runs a fixture. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash,createPublicKey} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {authorize,hash} from '../../lib/run6/scope.mjs';
import {approval,allowed,browserOps} from './run6-browser.mjs';
import {flows,browserTarget} from './run6-lifecycle.mjs';
import {contractFor} from './release-target.mjs';

const digest=b=>createHash('sha256').update(b).digest('hex');
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const text=v=>assert(typeof v==='string' && v.trim() && !/[<>]/.test(v),'missing reviewer input');
const fingerprint=v=>assert.match(v,/^[a-f0-9]{64}$/);
export function checkTarget(pin,build){
 const previous=contractFor('653').release;
 assert.deepEqual(pin,JSON.parse(process.env.EA_RUN6_RELEASE||'null'),'independent release pin required');
 assert.equal(build.environment,'preview');
 assert.equal(build.branch,pin.branch);assert.equal(build.commitSha,pin.commit);
 assert.match(pin.branch,/^ea\/[a-zA-Z0-9._-]+$/);
 assert.match(pin.commit,/^[0-9a-f]{40}$/);assert.match(pin.tree,/^[0-9a-f]{40}$/);
 assert.match(pin.origin,/^https:\/\/ea-payments-[a-z0-9]+-the-architects-projects-cc813778\.vercel\.app$/);
 assert.match(pin.deployment,/^dpl_[a-zA-Z0-9]+$/);
 for(const k of ['commit','deployment','origin'])assert.notEqual(pin[k],previous[k]);
 for(const k of ['projects','hashes'])assert.deepEqual(pin[k],previous[k]);
 assert.equal(git('rev-parse',pin.commit+'^{tree}'),pin.tree);
}
export function validateDraft(s){
 assert.equal(s.scope,'653-disposable-preview');
 assert.deepEqual(s.release,JSON.parse(process.env.EA_RUN6_RELEASE));
 assert(s.disposable===true && s.sinkOnly===true && s.externalDelivery===false && s.production===false);
 assert(['alpha','beta'].includes(s.tenant));assert.match(s.marker,/^ea653-[a-z0-9-]{8,60}$/);
 text(s.operator);text(s.approver);assert.notEqual(s.operator.trim().toLowerCase(),s.approver.trim().toLowerCase());
 assert(Date.parse(s.expires)>Date.now() && s.expires.endsWith('Z'));
 for(const k of ['install','backup','restore','sink','cleanupPlan'])text(s.review[k]);
 fingerprint(s.review.fixtureSha256);
 assert(Number.isSafeInteger(s.review.costCeilingCents)&&s.review.costCeilingCents>=0);
 if(s.mode==='browser'){
  assert.equal(s.lane,'noncommercial');assert(s.module!=='billing' && Object.hasOwn(flows,s.module));
  assert.deepEqual(browserTarget(s),s.release);
  assert(!s.checkout && !s.checkoutScope && !s.refund);
  assert(Array.isArray(s.writes)&&s.writes.length&&s.writes.every(p=>allowed(s,p,'POST')));
  const required={connect:['destination','logoHash'],landing:['destination'],messaging:['sink'],calendar:['start'],ctp:['flowId'],people:['contactId'],settings:['before','after'],dashboard:['widgets'],documents:['sha256'],ask:['allowedSources'],reports:['totals']};
  for(const k of required[s.module]??[])assert(s[k]!=null&&s[k]!=='','missing fixture '+k);
  const [action,observe]=flows[s.module],c=s.controls;
  browserOps(s);
  for(const k of [action,observe]){
   text(c[k].fields.id.selector);
   for(const field of Object.values(c[k].fields))text(field.selector);
  }
  text(c[observe].fields.marker.selector);text(c.absent.ready);text(c.recover.confirm);text(c.cleanup.confirm);
  for(const name of [action,observe,'invalid','recover','cleanup','deny','absent']){
   for(const step of c[name].steps){
    if(step.response)assert(allowed(s,step.response,'POST'));
    if(step.click)assert(!/publish|send email|charge|pay now|go live/i.test(step.click));
   }
  }
  return;
 }
 assert.equal(s.mode,'provider');assert.equal(s.lane,'payment');
 assert.equal(s.release.branch,'ea/dual-launch-integration-20261215');
 assert.equal(s.identityMode,'run6-payment-mfa-v1');
 assert.equal(s.identityRole,'sandbox-payment-operator');assert.equal(s.readerRole,'sandbox-payment-reader');
 assert.equal(s.checkout,'approved-test-only');assert(s.privateDispatch===true && s.refund===true);
 fingerprint(s.subjectHash);
 const ids=['writer','reader','foreign'].map(k=>s.sessions[k]);ids.forEach(fingerprint);
 assert.equal(new Set(ids).size,3);
 text(s.review.testAccount);text(s.review.webhookDestination);
 const {requestId,offering,amount,inputs}=s.order;
 assert.match(requestId,/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/);
 assert.match(offering,/^[a-z0-9-]{1,64}$/);assert(!['qr','digital-card'].includes(offering));
 assert(Number.isSafeInteger(amount)&&amount>=50&&amount<=500&&amount<=s.review.costCeilingCents);
 assert(Array.isArray(inputs));
 const base={requestId,offering,amount};
 s.inputsHash=hash(inputs);s.orderHash=hash([requestId,offering,amount]);
 s.requests=[hash({...base,action:'checkout',inputs}),...['delivery','status','refund'].map(action=>hash({...base,action}))];
}
export function verifySigned(bytes,signature,key){
 const pub=createPublicKey(key);
 assert.equal(pub.asymmetricKeyType,'ed25519');
 assert.equal(digest(pub.export({type:'spki',format:'der'})),process.env.EA_RUN6_REVIEWER_SHA256,'independent key fingerprint mismatch');
 const scope=JSON.parse(bytes);validateDraft(scope);
 if(scope.lane==='noncommercial'){approval(bytes,signature,key);return}
 const env={payload:bytes.toString('base64url'),signature:signature.toString('base64url')};
 const checked=authorize(env,'payment',JSON.parse(process.env.EA_RUN6_RELEASE));
 assert.deepEqual(checked,scope);
 assert.equal(digest(createPublicKey(process.env.EA_RUN6_APPROVAL_PUBLIC_KEY).export({type:'spki',format:'der'})),process.env.EA_RUN6_REVIEWER_SHA256);
 return env;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const [mode,pinFile,buildFile,input,out,sig,key]=process.argv.slice(2);
 const pin=read(pinFile);checkTarget(pin,read(buildFile));
 const bytes=readFileSync(input),scope=JSON.parse(bytes);validateDraft(scope);
 if(scope.lane==='payment'){
  for(const path of ['lib/run6/scope.mjs','lib/run6/checkout.mjs','lib/factory-preview-identity.ts','app/api/portal/[slug]/run6/[lane]/route.js','lib/run6/payment-identity.ts','lib/run6/payment-challenges.ts','scripts/final-launch/run6-provider.mjs','app/api/ea-storefront/run6-identity/route.ts']){
   assert.equal(git('rev-parse',pin.commit+':'+path),git('hash-object',path),'review payment source changes before preparing this target');
  }
 }
 let output;
 if(mode==='prepare')output=Buffer.from(JSON.stringify(scope,null,2)+'\n');
 else{
  assert.equal(mode,'verify');
  const envelope=verifySigned(bytes,readFileSync(sig),readFileSync(key));
  output=Buffer.from(JSON.stringify(envelope??{verifiedScopeSha256:digest(bytes),operationalCredit:0})+'\n');
 }
 writeFileSync(out,output,{mode:0o600,flag:'wx'});
 console.log(mode,scope.lane,scope.tenant,digest(output),'no operational credit');
}
