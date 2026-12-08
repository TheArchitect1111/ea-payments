import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {productAvailable} from '../lib/ea-agent-qr-launch-scope.ts';
import {explicitOwner} from '../lib/ea-agent-manager-owner.ts';
const preview={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'ea/agent-qr-launch-candidate-20261208'};
const production={VERCEL_ENV:'production',EA_QR_STUDIO_STATIC_ENABLED:'1',EA_AGENT_MANAGER_ENABLED:'1'};
test('launch scope: fail closed, correct Preview branch and independent Production flags',()=>{
 for(const feature of ['static-qr','agent-manager'] as const){
  assert.equal(productAvailable(feature,'anything',preview),true);
  assert.equal(productAvailable(feature,'anything',{...preview,VERCEL_GIT_COMMIT_REF:'main'}),false);
  assert.equal(productAvailable(feature,'efficiencyarchitects.online',{VERCEL_ENV:'production'}),false);
  assert.equal(productAvailable(feature,'efficiencyarchitects.online',production),true);
  assert.equal(productAvailable(feature,'tb3.online',production),false);
  assert.equal(productAvailable(feature,'evil.efficiencyarchitects.online',production),false);
 }
});
test('explicit signed owner with MFA only',()=>{
 const secret='fixture-only-secret',now=Date.now(),good={email:'owner@example.invalid',role:'owner',mfa:true,exp:now+60000};
 const sign=(x:object,s=secret)=>{const p=Buffer.from(JSON.stringify(x)).toString('base64url');return p+'.'+createHmac('sha256',s).update(p).digest('hex')};
 assert.equal(explicitOwner(sign(good),secret,now),true);
 for(const bad of [{...good,role:'admin'},{...good,role:'viewer'},{...good,mfa:false},{...good,exp:now},{...good,email:'admin'},{exp:now+60000}]){
  assert.equal(explicitOwner(sign(bad),secret,now),false);
 }
 assert.equal(explicitOwner(sign(good,'wrong'),secret,now),false);
 assert.equal(explicitOwner(undefined,secret,now),false);
});
