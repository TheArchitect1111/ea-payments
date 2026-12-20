import test from 'node:test';
import assert from 'node:assert/strict';
import { artifactSha256 } from '../lib/client-first-policy/gate.mjs';
import { encodeProposalEmailEnvelope, readReviewedProposalEmail } from '../lib/client-first-policy/publisher-envelope.mjs';

const fixture = Object.freeze({
  organizationId:'fixture-tenant', proposalId:'fixture-proposal', revision:'r1', channel:'admin',
  from:'sender@example.invalid', to:'synthetic@example.invalid', replyTo:null,
  subject:'Synthetic no-delivery fixture', html:'<p>Fictional only.</p>', text:'Fictional only.',
});
const readError = { message:'PROPOSAL_PUBLISHER_ENVELOPE_INVALID' };
const approvalsFor = (input, bytes) => ({
  organizationId:input.organizationId, proposalId:input.proposalId, revision:input.revision,
  channel:input.channel, artifactSha256:artifactSha256(bytes),
});

for (const channel of ['admin','ctp']) {
  test(channel + ' round trips exact reviewed sender, recipient and payload', () => {
    const input = {...fixture,channel,replyTo:'help@example.invalid'};
    const b = encodeProposalEmailEnvelope(input);
    assert.deepEqual(readReviewedProposalEmail(b,approvalsFor(input,b)),input);
    assert.deepEqual(b,encodeProposalEmailEnvelope(Object.fromEntries(Object.entries(input).reverse())));
  });
}

test('changing any outgoing field invalidates the reviewed digest', () => {
  const b = encodeProposalEmailEnvelope(fixture);
  for (const [key,v] of Object.entries({
    from:'different-sender@example.invalid', to:'somebody-else@example.invalid',
    replyTo:'other-reply@example.invalid', subject:'Altered', html:'<p>Altered</p>', text:'Altered',
  })) {
    const tampered = encodeProposalEmailEnvelope({...fixture,[key]:v});
    assert.throws(() => readReviewedProposalEmail(tampered,approvalsFor(fixture,b)),readError,key);
  }
});

test('even reviewed bytes cannot be read under another tenant, proposal, revision or channel', () => {
  const b = encodeProposalEmailEnvelope(fixture);
  for (const [k,v] of Object.entries({organizationId:'other',proposalId:'other',revision:'r2',channel:'ctp'})) {
    assert.throws(() => readReviewedProposalEmail(b,{...approvalsFor(fixture,b),[k]:v}),readError,k);
  }
});

test('missing/extra fields, unsupported transport, header injection and oversized body fail closed', () => {
  const {replyTo,...missing} = fixture;
  for (const invalid of [missing,{...fixture,cc:'test@example.invalid'},{...fixture,attachments:[]},
    {...fixture,to:'foo@example.invalid,bar@example.invalid'}, {...fixture,subject:'Hi\r\nBcc: test@example.invalid'},
    {...fixture,channel:'broadcast'}, {...fixture,html:'x'.repeat(512*1024)}]) {
    assert.throws(() => encodeProposalEmailEnvelope(invalid),readError);
  }
});

test('noncanonical bytes fail even when the asserted digest matches; result is immutable', () => {
  const b = encodeProposalEmailEnvelope(fixture);
  const extraWhitespace = Buffer.concat([b,Buffer.from(' ')]);
  assert.throws(() => readReviewedProposalEmail(extraWhitespace,approvalsFor(fixture,extraWhitespace)),readError);
  const read = readReviewedProposalEmail(b,approvalsFor(fixture,b));
  assert.throws(() => { read.to='another@example.invalid'; },TypeError);
  b.fill(0);
  assert.equal(read.to,fixture.to);
});
