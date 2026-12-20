import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { createMarketingReviewEnvelope } from '../scripts/eacp/sign-marketing-review.mjs';
import { createMarketingReviewerRegistration, verifyCandidateBoundMarketingApproval } from '../lib/eacp-marketing-review.mjs';

const candidate = {
  repository: 'TheArchitect1111/ea-payments',
  branch: 'ea/guard-marketing-qr-fix-20261219',
  commitSha: 'faaeef41751c2f83728a40cdb4f9628cfda03747',
  deploymentId: 'dpl_26TQqyCvMT1TdgaMeAHphDLb9184',
  deploymentUrl: 'https://ea-payments-7ylul0z90-the-architects-projects-cc813778.vercel.app',
};

function fixture() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const now = new Date('2026-12-19T18:00:00.000Z');
  const statement = {
    version: 'ea-guard-marketing-review/v1',
    launchId: 'launch-synthetic-only',
    decision: 'approved',
    candidate,
    reviewerId: 'reviewer-fixture@example.invalid',
    keyId: 'fixture-ed25519-v1',
    reviewedAt: now.toISOString(),
  };
  const trustedReviewers = [{ reviewerId: statement.reviewerId, keyId: statement.keyId, publicKey }];
  const registeredReviewers = [createMarketingReviewerRegistration({ actorEmail: statement.reviewerId, keyId: statement.keyId, trustedReviewers, now })];
  const launch = { id: statement.launchId, releaseBinding: { ...candidate, preparedBy: 'preparer@example.invalid' } };
  return { privateKey, statement, trustedReviewers, registeredReviewers, launch, now };
}

test('signer produces a verifier-compatible envelope for a fictional candidate and key', () => {
  const f = fixture();
  const envelope = createMarketingReviewEnvelope(f.statement, f.privateKey, f.now.getTime());
  const verified = verifyCandidateBoundMarketingApproval({
    launch: f.launch,
    attestation: envelope,
    actorEmail: f.statement.reviewerId,
    registeredReviewers: f.registeredReviewers,
    trustedReviewers: f.trustedReviewers,
    now: f.now,
  });
  assert.equal(verified.reviewerId, 'reviewer-fixture@example.invalid');
  assert.equal(verified.statementSha256.length, 64);
  assert.equal(envelope.signature.length > 80, true);
});

test('signer rejects an invalid candidate binding before signing', () => {
  const f = fixture();
  assert.throws(() => createMarketingReviewEnvelope({ ...f.statement, candidate: { ...candidate, deploymentId: 'x' } }, f.privateKey, f.now.getTime()), /Candidate binding is invalid/);
});

test('review verifier rejects a valid signature under a different reviewer identity', () => {
  const f = fixture();
  const envelope = createMarketingReviewEnvelope(f.statement, f.privateKey, f.now.getTime());
  assert.throws(() => verifyCandidateBoundMarketingApproval({
    launch: f.launch,
    attestation: envelope,
    actorEmail: 'other-reviewer@example.invalid',
    registeredReviewers: f.registeredReviewers,
    trustedReviewers: f.trustedReviewers,
    now: f.now,
  }), error => error.code === 'EACP_MARKETING_SIGNATURE_BINDING_MISMATCH');
});

