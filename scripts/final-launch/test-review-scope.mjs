import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {validateDraft,checkTarget,verifySigned} from './review-scope.mjs';
import {readCheckoutScope,approvedCheckoutBody} from '../../lib/run6/storefront-checkout-client.mjs';
import {contractFor} from './release-target.mjs';
import {hash} from '../../lib/run6/scope.mjs';

const rev=x=>execFileSync('git',['rev-parse',x],{encoding:'utf8'}).trim();
const release={...contractFor('653').release,commit:rev('HEAD'),tree:rev('HEAD^{tree}'),
 origin:'https://ea-payments-fixture-the-architects-projects-cc813778.vercel.app',
 deployment:'dpl_UnitFixture',branch:'ea/dual-launch-integration-20261215'};
process.env.EA_RUN6_RELEASE=JSON.stringify(release);
const build={environment:'preview',commitSha:release.commit,branch:release.branch};
checkTarget(release,build);
for(const key of Object.keys(release))assert.throws(()=>checkTarget({...release,[key]:null},build));
for(const key of Object.keys(build))assert.throws(()=>checkTarget(release,{...build,[key]:'wrong'}));
const {privateKey,publicKey}=generateKeyPairSync('ed25519');
const key=publicKey.export({type:'spki',format:'pem'});
process.env.EA_RUN6_APPROVAL_PUBLIC_KEY=key;
process.env.EA_RUN6_REVIEWER_SHA256=createHash('sha256').update(publicKey.export({type:'spki',format:'der'})).digest('hex');
const marker='ea653-unit-fixture',endpoint='/api/portal/'+marker;
const common={scope:'653-disposable-preview',release,tenant:'alpha',operator:'unit-op',approver:'unit-review',
 expires:new Date(Date.now()+60000).toISOString(),disposable:true,sinkOnly:true,externalDelivery:false,production:false,marker,
 review:{install:'unit',backup:'unit',restore:'unit',sink:'unit',cleanupPlan:'unit',fixtureSha256:hash(marker),costCeilingCents:100}};
const controls=Object.fromEntries(['updateContact','deduplicatedContact','absent','invalid','recover','cleanup','deny'].map(name=>
 [name,{ready:'loaded',confirm:'done',steps:['updateContact','invalid','cleanup'].includes(name)?[{click:'Unit',response:endpoint}]:[],
 resource:endpoint,fields:{id:{selector:'output'},marker:{selector:'output'}}}]));
const non={...common,mode:'browser',lane:'noncommercial',module:'people',contactId:'unit',writes:[endpoint],controls};
const pay={...common,mode:'provider',lane:'payment',identityMode:'run6-payment-mfa-v1',identityRole:'sandbox-payment-operator',
 readerRole:'sandbox-payment-reader',sessions:{writer:hash('writer'),reader:hash('reader'),foreign:hash('foreign')},
 subjectHash:hash('subject'),order:{offering:'brand-identity',requestId:randomUUID(),amount:100,inputs:[]},
 checkout:'approved-test-only',refund:true,privateDispatch:true,review:{...common.review,testAccount:'unit',webhookDestination:'unit'}};
for(const s of [non,pay]){
 validateDraft(s);
 for(const change of [{production:true},{operator:'UNIT-REVIEW'},{expires:'2000-01-01T00:00:00Z'},{externalDelivery:true}])
  assert.throws(()=>validateDraft({...s,...change}));
 const b=Buffer.from(JSON.stringify(s)),sig=sign(null,b,privateKey);
 assert.throws(()=>verifySigned(Buffer.concat([b,Buffer.from(' ')]),sig,key));
 const env=verifySigned(b,sig,key);
 if(s===pay){
  const decoded=readCheckoutScope(env,release,pay.order.offering);
  for(const op of ['checkout','status','delivery','refund'])await approvedCheckoutBody(decoded,op);
 }
}
assert.throws(()=>validateDraft({...non,module:'billing'}));
assert.throws(()=>validateDraft({...non,writes:['/api/portal/payment']}));
assert.throws(()=>validateDraft({...pay,sessions:{...pay.sessions,reader:pay.sessions.writer}}));
assert.throws(()=>validateDraft({...pay,order:{...pay.order,amount:101}}));
console.log('PASS offline pin checks, lane isolation, signature integrity, checkout client interoperability. Ephemeral fixtures only.');
