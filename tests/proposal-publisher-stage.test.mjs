import test from 'node:test';
import assert from 'node:assert/strict';
import {artifactSha256,policy,proposalSha256} from '../lib/client-first-policy/gate.mjs';
import {encodeProposalEmailEnvelope} from '../lib/client-first-policy/publisher-envelope.mjs';
import {stageSyntheticPublisherIntent} from '../lib/client-first-policy/publisher-stage.mjs';

function fixture(overrides={}) {
  const scope={kind:'authorized-synthetic-preview',organizationId:'fixture-tenant',channel:'ctp',
    commit:'a'.repeat(40),host:'fixture.vercel.app',actorId:'author@example.invalid',reviewerId:'reviewer@example.invalid'};
  const request={proposalId:'fixture-proposal',revision:'r1'};
  const proposal={
    policyId:policy.id,id:request.proposalId,revision:request.revision,division:'factory',offering:'portal',authorId:scope.actorId,mode:'final',
    discovery:{client:'Fixture client',context:'Requests are shared',consequences:'Requests wait without ownership',
      sources:[{id:'interview',kind:'client_record',ref:'fixture',excerpt:'Requests wait',verified:true}],constraints:['No external data'],unknowns:[],
      needs:[{id:'ownership',sourceId:'interview',priority:'high',problem:'Requests wait',desiredOutcome:'Visible ownership',
        baseline:{metric:'waiting requests',state:'unknown',measurementPlan:'Observe fictional handoff'}}]},
    claims:[{id:'problem',kind:'fact',text:'Requests wait',sourceId:'interview'}],
    solution:[{id:'routing',needIds:['ownership'],deliverable:'Routing guide',approach:'Demonstrate ownership',
      acceptance:{measure:'Owner shown',target:'Named owner',verification:'Observe fictional handoff'}}],
    commercial:Object.fromEntries(policy.requiredCommercialFields.map(k=>[k,'Fixture term'])),
    narrative:[{section:'client',needId:'ownership',claimIds:['problem'],text:'Requests wait'},
      {section:'solution',text:'A routing guide makes owners visible.'},{section:'investment',text:'Fixture term'}],
  };
  const artifactBytes=encodeProposalEmailEnvelope({organizationId:scope.organizationId,proposalId:request.proposalId,revision:request.revision,
    channel:scope.channel,from:'sender@example.invalid',to:'recipient@example.invalid',replyTo:null,subject:'Synthetic proposal',
    html:'<p>Hold only</p>',text:null,...overrides});
  const review={id:'review-a',policyId:policy.id,proposalId:request.proposalId,revision:request.revision,reviewerId:scope.reviewerId,
    decision:'pass',reviewedAt:'2026-12-20T15:00:00.000Z',artifactSha256:artifactSha256(artifactBytes),proposalSha256:proposalSha256(proposal),
    checks:{buyerOpening:true,sourceFidelity:true,needSolutionTraceability:true,credibleOutcomes:true,commercialClarity:true,mobileOrRequiredFormat:true}};
  const candidate={organizationId:scope.organizationId,channel:scope.channel,commit:scope.commit,host:scope.host,proposal,artifactBytes,review};
  return {scope,request,candidate};
}

test('stages reviewed fixture only once and returns byte-identical receipt on replay',async()=>{
  const input=fixture();
  const staged=await stageSyntheticPublisherIntent({...input,newId:()=> 'receipt-a'});
  assert.equal(staged.status,'STAGED_NO_DELIVERY',JSON.stringify(staged));
  assert.equal(staged.changed,true);
  assert.equal(staged.receipt.deliveryEnabled,false);
  assert.deepEqual(Buffer.from(staged.receipt.envelopeBase64,'base64'),input.candidate.artifactBytes);
  const replay=await stageSyntheticPublisherIntent({...input,existing:staged.receipt,newId:()=> assert.fail('created second receipt')});
  assert.deepEqual(replay,{...staged,changed:false});
  const conflict=await stageSyntheticPublisherIntent({...input,existing:{...staged.receipt,reviewId:'different'}});
  assert.deepEqual(conflict,{status:'BLOCKED',errors:['PUBLISHER_EXISTING_RECEIPT_CONFLICT']});
});

test('actor, tenant, reviewer or deployment mismatch changes no candidate or receipt',async()=>{
  for (const patch of [{kind:'production'},{actorId:'other@example.invalid'},{organizationId:'other'},{reviewerId:'author@example.invalid'},
    {host:'other.vercel.app'},{commit:'b'.repeat(40)}]) {
    const input=fixture();
    const original=JSON.stringify(input.candidate);
    const rejected=await stageSyntheticPublisherIntent({...input,scope:{...input.scope,...patch},newId:()=>assert.fail('receipt created')});
    assert.equal(rejected.status,'BLOCKED');
    assert.equal(rejected.receipt,undefined);
    assert.equal(JSON.stringify(input.candidate),original);
  }
});

test('altered bytes, missing review and real destination never stage',async()=>{
  const base=fixture(), altered=fixture({subject:'Altered'});
  const real=fixture({to:'customer@example.com'});
  for (const input of [real,{...base,candidate:{...base.candidate,artifactBytes:altered.candidate.artifactBytes}},
    {...base,candidate:{...base.candidate,review:null}},{...base,request:{...base.request,revision:'r2'}}]) {
    const rejected=await stageSyntheticPublisherIntent({...input,newId:()=>assert.fail('receipt created')});
    assert.equal(rejected.status,'BLOCKED');
    assert.equal(rejected.receipt,undefined);
  }
});
