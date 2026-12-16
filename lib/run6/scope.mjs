import assert from 'node:assert/strict';
import {verify,createPublicKey,createHash} from 'node:crypto';
export const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const orgFor=t=>({alpha:'recEaFactoryPreviewAlpha',beta:'recEaFactoryPreviewBeta'})[t];
export function authorize(envelope,lane,release){
 const key=createPublicKey(process.env.EA_RUN6_APPROVAL_PUBLIC_KEY||'');
 assert.equal(key.asymmetricKeyType,'ed25519');
 const raw=Buffer.from(envelope.payload,'base64url');
 assert(verify(null,raw,key,Buffer.from(envelope.signature,'base64url')));
 const s=JSON.parse(raw);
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
