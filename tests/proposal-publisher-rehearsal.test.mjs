import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PUBLISHER_REHEARSAL_BRANCH, publisherRehearsalEnabled, resolvePublisherScope,
  persistPublisherRehearsal, visiblePublisherRehearsals,
} from '../lib/discovery/publisher-rehearsal.mjs';

const tenant='fixture-tenant';
const preparer='prepare@example.invalid',reviewer='review@example.invalid';
const env={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:PUBLISHER_REHEARSAL_BRANCH,
  VERCEL_GIT_COMMIT_SHA:'a'.repeat(40),VERCEL_URL:'fixture.vercel.app',EA_FACTORY_PREVIEW_STORAGE:'1',
  EA_CLIENT_FIRST_PUBLISHER_REHEARSAL:'1',EA_CLIENT_FIRST_PILOT_TENANT:tenant,
  EA_CLIENT_FIRST_PILOT_PREPARER_EMAIL:preparer,EA_CLIENT_FIRST_PILOT_REVIEWER_EMAIL:reviewer};
const scope=(email,e=env,org=tenant)=>resolvePublisherScope({organizationId:org,actor:{email}},e);

function fixture() {
  let state={version:0,unrelated:'preserved'},updates=0,id=0;
  const read=async()=>structuredClone(state);
  const update=async mutator=>{
    const draft=await read();
    const result=await mutator(draft);
    if(result===false)return;
    if(draft.version!==state.version)throw Error('STORE_CAS_CONFLICT');
    state={...draft,version:draft.version+1};updates++;
  };
  const execute=(who,input,options={})=>persistPublisherRehearsal({scope:scope(who),input,update,read,newId:()=>String(++id),...options});
  return {read,update,execute,updates:()=>updates};
}
const wire=(record,action)=>({id:record.id,channel:record.channel,artifactSha256:record.artifactSha256,proposalSha256:record.proposalSha256,action});
const accept=record=>({...wire(record,'review'),checks:Object.fromEntries(record.checks.map(k=>[k,true]))});

test('only the enabled exact Preview branch and two distinct members are admitted',()=>{
  assert.equal(publisherRehearsalEnabled(env),true);
  for (const patch of [{VERCEL_ENV:'production'},{VERCEL:'0'},{VERCEL_GIT_COMMIT_REF:'ea/issue-32-narrative'},
    {EA_CLIENT_FIRST_PUBLISHER_REHEARSAL:'0'},{EA_FACTORY_PREVIEW_STORAGE:'0'}]) {
    assert.throws(()=>scope(preparer,{...env,...patch}),{code:'PUBLISHER_PILOT_NOT_AVAILABLE'});
  }
  assert.throws(()=>scope(preparer,{...env,EA_CLIENT_FIRST_PILOT_REVIEWER_EMAIL:preparer}),{code:'PUBLISHER_PILOT_CONFIGURATION_REQUIRED'});
  assert.throws(()=>scope(preparer,env,'other'),{code:'PUBLISHER_PILOT_FORBIDDEN'});
  assert.throws(()=>scope('other@example.invalid'),{code:'PUBLISHER_PILOT_FORBIDDEN'});
});

test('both publisher channels stage in versioned state and replay without a write',async()=>{
  const f=fixture();
  const receipts=[];
  for(const channel of ['admin','ctp']) {
    const record=await f.execute(preparer,{channel,action:'prepare'});
    assert.equal(record.status,'PENDING_REVIEW');
    const reviewed=await f.execute(reviewer,accept(record));
    assert.equal(reviewed.status,'REVIEW_RECORDED');
    const staged=await f.execute(preparer,wire(record,'stage'));
    const replay=await f.execute(preparer,wire(record,'stage'));
    assert.equal(staged.status,'STAGED_NO_DELIVERY');
    assert.equal(staged.deliveryEnabled,false);
    assert.deepEqual(staged,replay);
    assert.equal(staged.envelope.to,'publisher-fixture-'+channel+'@example.invalid');
    receipts.push(staged.receiptId);
  }
  const state=await f.read();
  assert.equal(state.unrelated,'preserved');
  assert.equal(f.updates(),6);
  assert.equal(new Set(receipts).size,2);
  assert.equal(visiblePublisherRehearsals(state,scope(preparer)).length,2);
  assert.equal(visiblePublisherRehearsals(state,scope(preparer,{...env,VERCEL_GIT_COMMIT_SHA:'b'.repeat(40)})).length,0);
  assert.equal(visiblePublisherRehearsals(state,scope(preparer,{...env,EA_CLIENT_FIRST_PILOT_TENANT:'other'},'other')).length,0);
});

test('denied actions and tampered review pins leave the tenant version unchanged',async()=>{
  const f=fixture();
  const record=await f.execute(preparer,{channel:'ctp',action:'prepare'});
  for(const [who,action] of [[reviewer,{channel:'admin',action:'prepare'}],[preparer,wire(record,'stage')],
    [preparer,accept(record)],[reviewer,{...accept(record),artifactSha256:'f'.repeat(64)}]]) {
    await assert.rejects(f.execute(who,action));
    assert.equal(f.updates(),1);
  }
  await f.execute(reviewer,accept(record));
  await assert.rejects(f.execute(reviewer,wire(record,'stage')),{code:'PUBLISHER_PILOT_STAGING_DENIED'});
  assert.equal(f.updates(),2);
});

test('CAS conflict cannot overwrite another write; reload and replay use one durable receipt',async()=>{
  const f=fixture();
  const record=await f.execute(preparer,{channel:'admin',action:'prepare'});
  await f.execute(reviewer,accept(record));
  const outcomes=await Promise.allSettled([f.execute(preparer,wire(record,'stage')),f.execute(preparer,wire(record,'stage'))]);
  assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(outcomes.filter(r=>r.status==='rejected').length,1);
  const replay=await f.execute(preparer,wire(record,'stage'));
  assert.equal(replay.receiptId,outcomes.find(r=>r.status==='fulfilled').value.receiptId);
  assert.equal(f.updates(),3);
});

test('failed durable readback never returns a success receipt',async()=>{
  const f=fixture();
  const record=await f.execute(preparer,{channel:'admin',action:'prepare'});
  await f.execute(reviewer,accept(record));
  await assert.rejects(f.execute(preparer,wire(record,'stage'),{read:async()=>{
    const state=await f.read();
    state.proposalPublisherRehearsals[0].receipt.envelopeBase64='tampered';
    return state;
  }}),{code:'PUBLISHER_PILOT_READBACK_NOT_VERIFIED'});
  assert.equal((await f.execute(preparer,wire(record,'stage'))).status,'STAGED_NO_DELIVERY');
  assert.equal(f.updates(),3);
});
