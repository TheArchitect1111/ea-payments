import assert from 'node:assert/strict';
import test from 'node:test';
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { hashPassword } from '../lib/ea-password-hash';
import { createFactoryPreviewChallenge, completeFactoryPreviewChallenge, FACTORY_PREVIEW_SESSION_COOKIE, resolveFactoryPreviewPrincipal } from '../lib/factory-preview-identity';
import { PAYMENT_MFA_COOKIE, PAYMENT_SESSION_COOKIE, PAYMENT_IDENTITY_MODE, startPaymentIdentity, finishPaymentIdentity, readPaymentIdentity, authorizePaymentIdentity } from '../lib/run6/payment-identity';
import { hash, preview } from '../lib/run6/scope.mjs';

test('Dedicated payment identity requires password, MFA, exact release, subject and independent signed scope; no portal/Factory privilege grant',()=>{
 const alpha='alpha@example.test',beta='beta@example.test',pw=randomBytes(32).toString('hex');
 const keys=generateKeyPairSync('ed25519');
 const env={
  VERCEL:'1',VERCEL_ENV:'preview',VERCEL_TARGET_ENV:'preview',EA_FACTORY_PREVIEW_STORAGE:'1',
  VERCEL_URL:'ea-payments-test-the-architects-projects-cc813778.vercel.app',VERCEL_GIT_COMMIT_SHA:'a'.repeat(40),
  VERCEL_GIT_COMMIT_REF:'ea/dual-launch-integration-20261215',VERCEL_DEPLOYMENT_ID:'dpl_fixture',
  EA_FACTORY_PREVIEW_IDENTITY_SECRET:randomBytes(48).toString('base64url'),
  EA_FACTORY_PREVIEW_TENANT_MAP_JSON:JSON.stringify({recEaFactoryPreviewAlpha:'org_preview_ea-factory-alpha',recEaFactoryPreviewBeta:'org_preview_ea-factory-beta'}),
  EA_FACTORY_PREVIEW_IDENTITIES:JSON.stringify({alpha:{email:alpha,passwordHash:hashPassword(pw)},beta:{email:beta,passwordHash:hashPassword(pw)}}),
  RESEND_API_KEY:'configured-test',RESEND_FROM_EMAIL:'mail@example.test',EA_AUTH_2FA_DISABLED:'0',
  EA_RUN6_APPROVAL_PUBLIC_KEY:keys.publicKey.export({type:'spki',format:'pem'}).toString()
 };
 const old=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
 const request=(cookie:string,name=PAYMENT_SESSION_COOKIE)=>({cookies:{get:(n:string)=>n===name?{value:cookie}:undefined}});
 const envelope=(scope:object)=>{const b=Buffer.from(JSON.stringify(scope));return {payload:b.toString('base64url'),signature:sign(null,b,keys.privateKey).toString('base64url')}};
 try {
  Object.assign(process.env,env);
  assert.equal(startPaymentIdentity(alpha,'wrong'),null);
  const a=startPaymentIdentity(alpha,pw)!;
  assert.ok(a);
  assert.equal(readPaymentIdentity(request(a.challenge)),null);
  assert.equal(finishPaymentIdentity(a.challenge,'wrong'),null);
  const factory=createFactoryPreviewChallenge(alpha,'client');
  const factorySession=completeFactoryPreviewChallenge(factory.token,factory.code,'client')!;
  assert.equal(finishPaymentIdentity(factory.token,factory.code),null);
  assert.equal(readPaymentIdentity(request(factorySession)),null);
  const session=finishPaymentIdentity(a.challenge,a.code)!;
  assert.ok(session);
  assert.equal(resolveFactoryPreviewPrincipal(request(session,FACTORY_PREVIEW_SESSION_COOKIE)),null);
  const req=request(session),identity=readPaymentIdentity(req)!;
  assert.equal(identity.tenant,'alpha');
  const body={action:'status',requestId:'synthetic-fixture'};
  const scope={scope:'653-disposable-preview',lane:'payment',release:{...preview(),tree:'b'.repeat(40)},tenant:'alpha',
   identityMode:PAYMENT_IDENTITY_MODE,identityRole:'sandbox-payment-operator',subjectHash:hash(alpha),checkout:'approved-test-only',
   privateDispatch:true,refund:true,disposable:true,production:false,externalDelivery:false,sinkOnly:true,
   requests:[hash(body)],marker:'ea653-identity-fixture',operator:'operator-fixture',approver:'reviewer-fixture',expires:new Date(Date.now()+60000).toISOString()};
  const slug='ea-factory-preview-alpha';
  assert.equal(authorizePaymentIdentity(req,envelope(scope),slug,body)?.subject,alpha);
  assert.equal(authorizePaymentIdentity(req,envelope(scope),'ea-factory-preview-beta',body),null);
  assert.equal(authorizePaymentIdentity(req,envelope(scope),slug,{action:'refund'}),null);
  for(const change of [{identityMode:undefined},{identityRole:'owner'},{tenant:'beta'},{subjectHash:hash(beta)},{production:true},{checkout:'live'},{privateDispatch:false},{refund:false},{expires:'2000-01-01'},{approver:scope.operator}]){
   assert.equal(authorizePaymentIdentity(req,envelope({...scope,...change}),slug,body),null);
  }
  assert.equal(authorizePaymentIdentity(request(factorySession),envelope(scope),slug,body),null);
  assert.equal(authorizePaymentIdentity(req,{payload:envelope(scope).payload,signature:'wrong'},slug,body),null);
  const b=startPaymentIdentity(beta,pw)!;const br=request(finishPaymentIdentity(b.challenge,b.code)!);
  assert.equal(readPaymentIdentity(br)?.tenant,'beta');
  assert.equal(authorizePaymentIdentity(br,envelope(scope),slug,body),null);
  process.env.VERCEL_DEPLOYMENT_ID='dpl_other';
  assert.equal(readPaymentIdentity(req),null);
  process.env.VERCEL_DEPLOYMENT_ID=env.VERCEL_DEPLOYMENT_ID;
  process.env.VERCEL_GIT_COMMIT_REF='main';assert.equal(readPaymentIdentity(req),null);
  process.env.VERCEL_GIT_COMMIT_REF=env.VERCEL_GIT_COMMIT_REF;
  process.env.EA_AUTH_2FA_DISABLED='1';assert.equal(readPaymentIdentity(req),null);
  process.env.EA_AUTH_2FA_DISABLED='0';
  process.env.VERCEL_ENV='production';assert.equal(readPaymentIdentity(req),null);
  assert.equal(startPaymentIdentity(alpha,pw),null);
 } finally {for(const [k,v] of Object.entries(old)){if(v===undefined)delete process.env[k];else process.env[k]=v}}
});
