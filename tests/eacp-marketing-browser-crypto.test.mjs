import test from 'node:test';
import assert from 'node:assert/strict';
import { createPublicKey, verify } from 'node:crypto';
import { webcrypto } from 'node:crypto';
import { createBrowserMarketingReviewKey, signBrowserMarketingReview } from '../lib/marketing-review-browser-crypto.mjs';
import { loadTrustedMarketingReviewers, createMarketingReviewerRegistration, verifyCandidateBoundMarketingApproval } from '../lib/eacp-marketing-review.mjs';

test('browser key file encrypts private material and creates an Ed25519 signature the server can verify', async () => {
  const passphrase = 'fictional-browser-review-passphrase-2026';
  const created = await createBrowserMarketingReviewKey(passphrase, webcrypto);
  assert.match(created.publicKeyPem, /^-----BEGIN PUBLIC KEY-----/);
  assert.equal(JSON.stringify(created.encryptedPrivateKey).includes('PRIVATE KEY'), false);
  const statement = { z: 2, a: { decision: 'approved' } };
  const envelope = await signBrowserMarketingReview(created.encryptedPrivateKey, passphrase, statement, webcrypto);
  assert.deepEqual(envelope.statement, statement);
  assert.equal(verify(null, Buffer.from('{"a":{"decision":"approved"},"z":2}'), createPublicKey(created.publicKeyPem), Buffer.from(envelope.signature, 'base64')), true);
  await assert.rejects(signBrowserMarketingReview(created.encryptedPrivateKey, 'wrong-passphrase-000', statement, webcrypto), /Could not unlock/);
  await assert.rejects(signBrowserMarketingReview(' '.repeat(8193), passphrase, statement, webcrypto), /unexpectedly large/);
  await assert.rejects(signBrowserMarketingReview({ ...created.encryptedPrivateKey, unexpected: true }, passphrase, statement, webcrypto), /not a supported/);
  const altered = { ...created.encryptedPrivateKey, ciphertext: created.encryptedPrivateKey.ciphertext.slice(0, -4) + 'AAAA' };
  await assert.rejects(signBrowserMarketingReview(altered, passphrase, statement, webcrypto));
});

test('browser reviewer kit signs a candidate-bound v2 checklist accepted by the server verifier', async () => {
  const reviewerId = 'reviewer@example.invalid';
  const keyId = 'marketing-review-v1';
  const created = await createBrowserMarketingReviewKey('synthetic-test-passphrase-only-2026', webcrypto);
  const trustedReviewers = loadTrustedMarketingReviewers({ EA_GUARD_MARKETING_TRUSTED_REVIEWERS_JSON: JSON.stringify([
    { reviewerId, keyId, publicKeyPem: created.publicKeyPem, active: true },
  ]) });
  const registeredReviewers = [createMarketingReviewerRegistration({ actorEmail: reviewerId, keyId, trustedReviewers })];
  const launch = { id: 'launch-synthetic-review-0001', releaseBinding: {
    repository: 'TheArchitect1111/ea-payments', branch: 'ea/reviewer-kit-test', commitSha: 'a'.repeat(40),
    deploymentId: 'dpl_syntheticreview001', deploymentUrl: 'https://ea-payments-preview.vercel.app',
    preparedBy: 'implementation@example.invalid',
  } };
  const statement = {
    version: 'ea-guard-marketing-review/v2', reviewerId, keyId, launchId: launch.id, decision: 'approved',
    reviewedAt: new Date().toISOString(), candidate: { ...launch.releaseBinding },
    review: { summary: 'Synthetic crypto contract check.', checks: [
      'candidate-binding', 'all-offerings', 'primary-actions', 'responsive-mobile', 'accessibility',
      'content-accuracy', 'contact-inquiry', 'security-scope',
    ].map(id => ({ id, result: 'pass', note: '' })) },
  };
  delete statement.candidate.preparedBy;
  const attestation = await signBrowserMarketingReview(created.encryptedPrivateKey, 'synthetic-test-passphrase-only-2026', statement, webcrypto);
  const result = verifyCandidateBoundMarketingApproval({ launch, attestation, actorEmail: reviewerId,
    registeredReviewers, trustedReviewers, now: new Date() });
  assert.equal(result.statement.version, 'ea-guard-marketing-review/v2');
  assert.equal(result.reviewerId, reviewerId);
  assert.match(result.statementSha256, /^[a-f0-9]{64}$/);
  assert.match(result.signatureSha256, /^[a-f0-9]{64}$/);
});
