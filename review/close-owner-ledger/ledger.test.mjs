import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {handleLedger,parseConfig,verifyGrant} from './close-ledger-core.mjs';
import {createCloseOwnerLedger} from '../../lib/close-owner-ledger.mjs';
const h=v=>createHash('sha256').update(v).digest('hex');
const b64=v=>Buffer.from(v).toString('base64url');
const now=1900000000;
const kp=await crypto.subtle.generateKey('Ed25519',true,['sign','verify']);
const rsa=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk=await crypto.subtle.exportKey('jwk',rsa.publicKey);Object.assign(jwk,{kid:'fixture',alg:'RS256',use:'sig'});
const der=Buffer.from(await crypto.subtle.exportKey('spki',kp.publicKey));
const c={scope:'SYNTHETIC_TEST_ONLY',mandateDigest:'a'.repeat(64),policyDigest:'b'.repeat(64),operationsDigest:'c'.repeat(64),operatorHash:'d'.repeat(64),
 independentAcceptanceDigest:'e'.repeat(64),testAccountId:'acct_fixture',requestIds:['1'.repeat(32),'2'.repeat(32)],issuerSpki:b64(der),issuerFingerprint:h(der),
 release:{repository:'TheArchitect1111/ea-payments',branch:'ea/close-settlement-rehearsal-20261221',commitSha:'a'.repeat(40),deploymentId:'dpl_fixture',deploymentUrl:'https://ea-payments-fixture-the-architects-projects-cc813778.vercel.app'}};
const g={kind:'ea-close-routine-synthetic-v1',mandateDigest:c.mandateDigest,policyDigest:c.policyDigest,operationsDigest:c.operationsDigest,release:c.release,operatorHash:c.operatorHash,testAccountId:c.testAccountId,issued:now-1,expires:now+1800,requestIds:c.requestIds};
c.commitment=h(JSON.stringify([g.kind,g.mandateDigest,g.policyDigest,g.operationsDigest,g.release.repository,g.release.branch,g.release.commitSha,g.operatorHash,g.testAccountId,g.requestIds]));
const env={EA_CLOSE_LEDGER_ENABLED:'1',EA_CLOSE_LEDGER_OWNER_CONFIG:JSON.stringify(c)};
async function envelope(grant=g){let raw=Buffer.from(JSON.stringify(grant));return {payload:b64(raw),signature:b64(await crypto.subtle.sign('Ed25519',kp.privateKey,raw))}}
const e=await envelope();
const team='the-architects-projects-cc813778';
const claims={iss:'https://oidc.vercel.com/'+team,aud:'https://vercel.com/'+team,sub:'owner:'+team+':project:ea-payments:environment:preview',owner:team,owner_id:'team_s7mlAoJkDCQYaXiSC8nYDNIX',project:'ea-payments',project_id:'prj_u7zAr2vz8bLLC4s77xlU5FnB8VTM',deployment_id:'dpl_fixture',environment:'preview',iat:now-10,nbf:now-10,exp:now+3600};
async function jwt(extra={}){const v=b64(JSON.stringify({alg:'RS256',typ:'JWT',kid:'fixture'}))+'.'+b64(JSON.stringify({...claims,...extra}));return v+'.'+b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',rsa.privateKey,Buffer.from(v)))}
const token=await jwt();
const fetcher=async url=>{assert.equal(url,'https://oidc.vercel.com/'+team+'/.well-known/jwks');return Response.json({keys:[jwk]})};
function fixture(){let data={};let tail=Promise.resolve();return {storage:{transaction(cb){let run=tail.then(async()=>{let next=structuredClone(data);const out=await cb({get:async k=>structuredClone(next[k]),put:async(k,v)=>{next[k]=structuredClone(v)}});data=next;return out});tail=run.catch(()=>{});return run;}},read:()=>structuredClone(data['close-ledger-v1']),readIssue:()=>structuredClone(data['close-issuer-v1'])}}
const body=(phase='reserve',action='bind',slot=0,extra={})=>({phase,action,slot,envelope:e,...extra});
async function call(f,requestBody=body(),opts={}){return handleLedger(new Request('https://worker.example/close-ledger',{method:'POST',headers:{Authorization:'Bearer '+(opts.token??token),'Content-Type':'application/json'},body:JSON.stringify(requestBody)}),opts.env??env,f.storage,{fetcher,now:opts.now??now})}
const ok=async(r,status)=>{assert.equal(r.status,200);assert.equal((await r.json()).status,status)};
const held=async r=>assert.equal(r.status,403);
test('disabled and incomplete owner configuration fail closed',async()=>{await held(await call(fixture(),body(),{env:{}}));assert.throws(()=>parseConfig({...env,EA_CLOSE_LEDGER_OWNER_CONFIG:JSON.stringify({...c,independentAcceptanceDigest:null})}));});
test('wrong project, production and wrong deployment OIDC denied',async()=>{for(const x of [{project_id:'other'},{environment:'production'},{deployment_id:'dpl_other'}])await held(await call(fixture(),body(),{token:await jwt(x)}));});
test('expired OIDC and tampered OIDC signature denied',async()=>{await held(await call(fixture(),body(),{token:await jwt({exp:now-1})}));await held(await call(fixture(),body(),{token:token.slice(0,-3)+'AAA'}));});
test('wrong grant signature, scope, release and expired grant denied',async()=>{const f=fixture();await held(await call(f,body('reserve','bind',0,{envelope:{...e,signature:e.signature.slice(0,-3)+'AAA'}})));for(const x of [{testAccountId:'acct_wrong'},{release:{...g.release,deploymentId:'dpl_other'}},{expires:now-1}])await held(await call(f,body('reserve','bind',0,{envelope:await envelope({...g,...x})})));});
test('two simultaneous attempts yield one reservation, durable pending persists',async()=>{const f=fixture();const result=await Promise.all([call(f),call(f)]);assert.deepEqual(result.map(r=>r.status).sort(),[200,403]);assert.equal(f.read().slots[c.requestIds[0]].bind.status,'RESERVED');await held(await call(f));});
test('cannot skip steps, successful bind/settle/handoff seal in order',async()=>{const f=fixture();await held(await call(f,body('reserve','settle')));await ok(await call(f),'RESERVED');await held(await call(f,body('reserve','handoff')));for(const a of ['bind','settle','handoff']){if(a!=='bind')await ok(await call(f,body('reserve',a)),'RESERVED');await ok(await call(f,body('seal',a,0,{evidenceDigest:'f'.repeat(64)})),'SEALED');await held(await call(f,body('reserve',a)));}assert.equal(f.read().slots[c.requestIds[0]].handoff.status,'SEALED');});
test('same signed descriptor reissued with a different batch cannot reset ledger',async()=>{const f=fixture();await ok(await call(f),'RESERVED');await held(await call(f,body('reserve','bind',1,{envelope:await envelope({...g,issued:now-2})})));});
test('revocation sticky across both slots and after expiry',async()=>{const f=fixture();await ok(await call(f),'RESERVED');await ok(await call(f,body('revoke')),'REVOKED');await held(await call(f,body('reserve','bind',1)));await held(await call(f,body('seal','bind',0,{evidenceDigest:'f'.repeat(64)})));await ok(await call(f,body('revoke'),{now:now+1801}),'REVOKED');assert(f.read().revoked);});
test('expired operations unable to reserve or seal, status remains read-only',async()=>{const f=fixture();await ok(await call(f),'RESERVED');await held(await call(f,body('seal','bind',0,{evidenceDigest:'f'.repeat(64)}),{now:now+1801}));const before=f.read();await ok(await call(f,body('status'),{now:now+1801}),'STATUS_ONLY');assert.deepEqual(f.read(),before);});
test('independent adapter validates exact response and refuses other deployment or missing token',async()=>{const grant=await verifyGrant(c,e,false,now);const input={command:'bind',slot:0,envelope:e};const stub=async(url,opts)=>{assert.equal(url,'https://ea-guard-review-pilot.brickmail1.workers.dev/close-ledger');return handleLedger(new Request(url,opts),env,f.storage,{fetcher,now})};const f=fixture();const pin={...grant,requestId:g.requestIds[0],commitment:c.commitment,deployment:g.release.deploymentId};await createCloseOwnerLedger(token,stub)({phase:'reserve',grant:pin,input});await assert.rejects(createCloseOwnerLedger(token,stub)({phase:'reserve',grant:pin,input}));await assert.rejects(createCloseOwnerLedger('',stub)({phase:'reserve',grant:pin,input}));await assert.rejects(createCloseOwnerLedger(token,async()=>Response.json({status:'SEALED',deploymentId:'other'}))({phase:'seal',grant:pin,input,result:{ok:true}}));});

test('disabled ledger still permits authenticated irreversible revoke; revoked state cannot be re-enabled',async()=>{const f=fixture();await ok(await call(f),'RESERVED');const off={...env,EA_CLOSE_LEDGER_ENABLED:'0'};await held(await call(f,body('reserve','bind',1),{env:off}));await ok(await call(f,body('revoke'),{env:off}),'REVOKED');await held(await call(f,body('reserve','bind',1)));});

const {handleIssue}=await import('./close-ledger-core.mjs');
const privateDer=Buffer.from(await crypto.subtle.exportKey('pkcs8',kp.privateKey));
const issuerEnv={...env,EA_CLOSE_ISSUER_ENABLED:'1',EA_CUSTODY_KEY_V1:JSON.stringify({privatePkcs8:privateDer.toString('base64'),publicSpki:der.toString('base64')})};
async function issue(f,purpose='routine',opts={}){
 return handleIssue(new Request('https://worker.example/close-issue',{method:'POST',headers:{Authorization:'Bearer '+(opts.token??token),'Content-Type':'application/json'},body:JSON.stringify({purpose})}),opts.env??issuerEnv,f.storage,{fetcher,now:opts.now??now});
}
test('issuer disabled by default; independent acceptance pin and exact OIDC required',async()=>{
 const f=fixture();await held(await issue(f,'routine',{env}));await held(await issue(f,'routine',{token:await jwt({deployment_id:'dpl_other'})}));
 await held(await issue(f,'routine',{env:{...issuerEnv,EA_CUSTODY_KEY_V1:'{}'}}));assert.equal(f.read(),undefined);
});

test('owner issuer signs only one exact authenticated grant; concurrent requests return same envelope',async()=>{
 const f=fixture();const result=await Promise.all([issue(f),issue(f)]);assert.deepEqual(result.map(x=>x.status),[200,200]);const [a,b]=await Promise.all(result.map(x=>x.json()));
 assert.deepEqual(a.envelope,b.envelope);assert.equal(a.technicalDecision,'NOT_ISSUED_BY_THIS_ENDPOINT');assert.equal(a.mirrorEnrollmentAllowed,true);
 const verified=await verifyGrant(c,a.envelope,false,now);assert.equal(verified.expires,now+3600);
 const reserve=body('reserve','bind',0,{envelope:a.envelope});await ok(await call(f,reserve),'RESERVED');
 const next=await (await issue(f)).json();assert.equal(next.mirrorEnrollmentAllowed,false);assert.deepEqual(next.envelope,a.envelope);
 await held(await issue(f,'routine',{now:now+3601,token:await jwt({iat:now+3590,nbf:now+3590,exp:now+7000})}));
 await ok(await call(f,body('revoke','bind',0,{envelope:a.envelope})),'REVOKED');
 await held(await issue(f));
 const revoked=await issue(f,'revoke',{env:{...issuerEnv,EA_CLOSE_ISSUER_ENABLED:'0',EA_CLOSE_LEDGER_ENABLED:'0'}});assert.equal(revoked.status,200);assert.deepEqual((await revoked.json()).envelope,a.envelope);
});
