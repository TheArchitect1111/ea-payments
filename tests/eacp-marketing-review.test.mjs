import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import {
  canonicalReviewJson,
  createMarketingReviewerRegistration,
  isMarketingReleaseApprovalRequired,
  loadTrustedMarketingReviewers,
  requireMarketingCandidateBinding,
  validateEACPReleaseBinding,
  verifyCandidateBoundMarketingApproval,
} from '../lib/eacp-marketing-review.mjs';

const reviewerId = 'mia.reviewer@example.invalid';
const creatorId = 'implementation.admin@example.invalid';
const keyId = 'marketing-mia-2026-v1';
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const { privateKey: wrongPrivateKey, publicKey: wrongPublicKey } = generateKeyPairSync('ed25519');
const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' });
const wrongPublicKeyPem = wrongPublicKey.export({ type: 'spki', format: 'pem' });
const environment = {
  EA_GUARD_MARKETING_TRUSTED_REVIEWERS_JSON: JSON.stringify([
    { reviewerId, keyId, publicKeyPem, active: true },
    { reviewerId: 'other.reviewer@example.invalid', keyId: 'other-key-v1', publicKeyPem: wrongPublicKeyPem, active: true },
  ]),
};
const trustedReviewers = loadTrustedMarketingReviewers(environment);
const registeredReviewers = [createMarketingReviewerRegistration({
  actorEmail: reviewerId,
  keyId,
  trustedReviewers,
  now: new Date('2026-12-19T12:00:00.000Z'),
})];
const launch = {
  id: 'launch-marketing-20261219-abc123',
  releaseBinding: {
    repository: 'TheArchitect1111/ea-payments',
    branch: 'ea/guard-marketing-qr-fix-20261219',
    commitSha: 'faaeef41751c2f83728a40cdb4f9628cfda03747',
    deploymentId: 'dpl_26TQqyCvMT1TdgaMeAHphDLb9184',
    deploymentUrl: 'https://ea-payments-7ylul0z90-the-architects-projects-cc813778.vercel.app',
    preparedBy: creatorId,
  },
};

function statement(overrides = {}) {
  return {
    version: 'ea-guard-marketing-review/v1',
    launchId: launch.id,
    decision: 'approved',
    candidate: {
      repository: launch.releaseBinding.repository,
      branch: launch.releaseBinding.branch,
      commitSha: launch.releaseBinding.commitSha,
      deploymentId: launch.releaseBinding.deploymentId,
      deploymentUrl: launch.releaseBinding.deploymentUrl,
    },
    reviewerId,
    keyId,
    reviewedAt: '2026-12-19T12:30:00.000Z',
    ...overrides,
  };
}

function attestation(payload = statement(), signer = privateKey) {
  return {
    statement: payload,
    signature: sign(null, Buffer.from(canonicalReviewJson(payload)), signer).toString('base64'),
  };
}

function verify(payload, options = {}) {
  return verifyCandidateBoundMarketingApproval({
    launch,
    attestation: payload,
    actorEmail: reviewerId,
    registeredReviewers,
    trustedReviewers,
    now: new Date('2026-12-19T12:45:00.000Z'),
    ...options,
  });
}

function rejectsCode(fn, code) {
  assert.throws(fn, error => error.code === code);
}

test('registered independent reviewer signs the exact candidate and deployment', () => {
  const result = verify(attestation());
  assert.equal(result.reviewerId, reviewerId);
  assert.equal(result.publicKeyFingerprint, registeredReviewers[0].publicKeyFingerprint);
  assert.match(result.statementSha256, /^[a-f0-9]{64}$/);
  assert.match(result.signatureSha256, /^[a-f0-9]{64}$/);
});

test('signed v2 reviewer kit supports approval, rejection, and correction requests', () => {
  const checks = ['candidate-binding', 'all-offerings', 'primary-actions', 'responsive-mobile', 'accessibility', 'content-accuracy', 'contact-inquiry', 'security-scope']
    .map(id => ({ id, result: 'pass', note: '' }));
  const v2 = (decision, reviewedChecks = checks) => statement({
    version: 'ea-guard-marketing-review/v2', decision,
    review: { checks: reviewedChecks, summary: decision === 'approved' ? 'All checks passed.' : 'A correction is required.' },
  });
  assert.equal(verify(attestation(v2('approved'))).statement.version, 'ea-guard-marketing-review/v2');
  const issue = checks.map(item => item.id === 'accessibility' ? { ...item, result: 'needs-correction', note: 'Keyboard focus is not visible.' } : item);
  assert.equal(verify(attestation(v2('rejected', issue))).statement.decision, 'rejected');
  assert.equal(verify(attestation(v2('revision-requested', issue))).statement.decision, 'revision-requested');
  rejectsCode(() => verify(attestation(v2('approved', issue))), 'EACP_MARKETING_REVIEW_CHECKLIST_INVALID');
  rejectsCode(() => verify(attestation(v2('rejected', checks))), 'EACP_MARKETING_REVIEW_CHECKLIST_INVALID');
  const duplicate = [...checks.slice(1), checks[0]];
  duplicate[1] = { ...duplicate[1], id: duplicate[0].id };
  rejectsCode(() => verify(attestation(v2('approved', duplicate))), 'EACP_MARKETING_REVIEW_CHECKLIST_INVALID');
});

test('marketing release intent remains gated when candidate pins are omitted', () => {
  const unboundMarketingLaunch = {
    client: 'Efficiency Architects',
    goal: 'Launch the certified public marketing website',
    deliverable: 'Public marketing website',
    notes: 'Candidate-bound independent EA Guard review.',
  };
  assert.equal(isMarketingReleaseApprovalRequired(unboundMarketingLaunch), true);
  assert.throws(() => requireMarketingCandidateBinding(unboundMarketingLaunch), error =>
    error.code === 'EACP_MARKETING_CANDIDATE_BINDING_REQUIRED');
  assert.equal(isMarketingReleaseApprovalRequired({
    goal: 'Build a private training application', deliverable: 'Application', notes: 'Internal workflow',
  }), false);
});

test('missing signature is rejected', () => {
  rejectsCode(() => verify(undefined), 'EACP_MARKETING_SIGNATURE_REQUIRED');
});

test('signature from an incorrect key is rejected', () => {
  rejectsCode(() => verify(attestation(statement(), wrongPrivateKey)), 'EACP_MARKETING_SIGNATURE_INVALID');
});

test('signed mismatched commit is rejected', () => {
  const candidate = { ...statement().candidate, commitSha: '0'.repeat(40) };
  rejectsCode(() => verify(attestation(statement({ candidate }))), 'EACP_MARKETING_SIGNATURE_BINDING_MISMATCH');
});

test('signed mismatched deployment ID and URL are rejected', () => {
  const byId = { ...statement().candidate, deploymentId: 'dpl_wrong' };
  rejectsCode(() => verify(attestation(statement({ candidate: byId }))), 'EACP_MARKETING_SIGNATURE_BINDING_MISMATCH');
  const byUrl = { ...statement().candidate, deploymentUrl: 'https://wrong.example.invalid' };
  rejectsCode(() => verify(attestation(statement({ candidate: byUrl }))), 'EACP_MARKETING_SIGNATURE_BINDING_MISMATCH');
});

test('unregistered reviewer cannot approve even with a cryptographically valid signature', () => {
  const unauthorizedId = 'intruder@example.invalid';
  const payload = statement({ reviewerId: unauthorizedId, keyId: 'other-key-v1' });
  rejectsCode(() => verify(attestation(payload, wrongPrivateKey), { actorEmail: unauthorizedId }), 'EACP_MARKETING_REVIEWER_UNAUTHORIZED');
});

test('candidate preparer cannot act as the independent reviewer', () => {
  const payload = statement({ reviewerId: creatorId });
  rejectsCode(() => verify(attestation(payload), { actorEmail: creatorId }), 'EACP_MARKETING_SIGNATURE_BINDING_MISMATCH');
});

test('reviewer registration requires a matching externally trusted identity and key ID', () => {
  assert.throws(() => createMarketingReviewerRegistration({
    actorEmail: 'intruder@example.invalid',
    keyId,
    trustedReviewers,
  }), error => error.code === 'EACP_MARKETING_REVIEWER_UNAUTHORIZED');
});

test('candidate binding accepts the certified pins and rejects unsafe deployment URLs', () => {
  assert.deepEqual(validateEACPReleaseBinding(launch.releaseBinding), []);
  assert.deepEqual(validateEACPReleaseBinding({ ...launch.releaseBinding, deploymentUrl: 'http://example.invalid' }), ['deploymentUrl']);
  assert.ok(validateEACPReleaseBinding({ ...launch.releaseBinding, commitSha: 'not-a-commit' }).includes('commitSha'));
});

test('active reviewer registration cannot be silently replaced by a different trusted key', () => {
  const alternateTrustedKey = trustedReviewers.find(item => item.reviewerId === 'other.reviewer@example.invalid');
  assert.throws(() => createMarketingReviewerRegistration({
    actorEmail: reviewerId,
    keyId: alternateTrustedKey.keyId,
    trustedReviewers: [...trustedReviewers, { ...alternateTrustedKey, reviewerId }],
    existingReviewers: registeredReviewers,
  }), error => error.code === 'EACP_MARKETING_KEY_ROTATION_REQUIRED');
});

test('stale signed review is rejected', () => {
  const old = statement({ reviewedAt: '2026-12-17T12:00:00.000Z' });
  rejectsCode(() => verify(attestation(old)), 'EACP_MARKETING_SIGNATURE_EXPIRED');
});
