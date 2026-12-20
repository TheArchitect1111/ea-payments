import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  canonicalReviewJson,
  createMarketingReviewerRegistration,
} from '../lib/eacp-marketing-review.mjs';

const reviewerId = 'reviewer.service@example.invalid';
const keyId = 'service-test-key-v1';
const preparedBy = 'candidate.author@example.invalid';
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' });
const fingerprint = `sha256:${createHash('sha256').update(publicKey.export({ type: 'spki', format: 'der' })).digest('hex')}`;
const storeFileName = `eacp-independent-review-test-${process.pid}.json`;
const storePath = join(process.cwd(), '.data', storeFileName);

delete process.env.VERCEL;
delete process.env.AIRTABLE_API_KEY;
delete process.env.AIRTABLE_PAT;
delete process.env.AIRTABLE_PAYMENTS_BASE_ID;
delete process.env.EACP_AIRTABLE_TABLE;
process.env.EACP_STORE_FILE_NAME = storeFileName;
process.env.EA_GUARD_MARKETING_TRUSTED_REVIEWERS_JSON = JSON.stringify([
  { reviewerId, keyId, publicKeyPem, active: true },
]);

const { decideEACPApproval } = await import('../lib/eacp-launch.ts');
const reviewer = createMarketingReviewerRegistration({
  actorEmail: reviewerId,
  keyId,
  trustedReviewers: [{ reviewerId, keyId, publicKeyFingerprint: fingerprint, publicKey }],
});
const binding = {
  repository: 'TheArchitect1111/ea-payments',
  branch: 'ea/guard-marketing-qr-fix-20261219',
  commitSha: 'faaeef41751c2f83728a40cdb4f9628cfda03747',
  deploymentId: 'dpl_26TQqyCvMT1TdgaMeAHphDLb9184',
  deploymentUrl: 'https://ea-payments-7ylul0z90-the-architects-projects-cc813778.vercel.app',
  preparedBy,
};
const launchId = 'launch-marketing-20261219-service1';
const launch = {
  id: launchId,
  client: 'Efficiency Architects',
  goal: 'Launch the certified public marketing website',
  deliverable: 'Public marketing website',
  industry: 'Professional Services',
  notes: 'Synthetic service fixture.',
  status: 'under-review',
  createdAt: '2026-12-19T12:00:00.000Z',
  updatedAt: '2026-12-19T12:00:00.000Z',
  timestamp: '2026-12-19T12:00:00.000Z',
  protocolIds: [],
  protocolNames: [],
  projectBriefId: 'project-service-fixture',
  skinBriefId: 'skin-service-fixture',
  recommendedRepos: [],
  buildPackage: {
    projectBrief: {},
    skinBrief: {},
    approvedRepoSet: [],
    recommendedModules: [],
    codexBuildPrompt: 'synthetic',
  },
  approvalRecord: {
    id: `approval-${launchId}`,
    launchId,
    client: 'Efficiency Architects',
    status: 'queued',
    href: '/admin/ea-factory/approvals',
    queuedAt: '2026-12-19T12:00:00.000Z',
    reviewAreas: [],
    independentReviewRequired: true,
    releaseBinding: binding,
  },
  approvalQueue: {},
  auditTrail: [],
  links: { reviewPackage: '', projectBrief: '', skinBrief: '', approval: '', codexBuilder: '', deployment: '' },
  releaseBinding: binding,
};

const expectedCandidate = {
  repository: binding.repository,
  branch: binding.branch,
  commitSha: binding.commitSha,
  deploymentId: binding.deploymentId,
  deploymentUrl: binding.deploymentUrl,
};

function statement(overrides = {}) {
  return {
    version: 'ea-guard-marketing-review/v1',
    launchId,
    decision: 'approved',
    candidate: expectedCandidate,
    reviewerId,
    keyId,
    reviewedAt: '2026-12-19T12:30:00.000Z',
    ...overrides,
  };
}

function signedReview(payload = statement(), signer = privateKey) {
  return {
    statement: payload,
    signature: sign(null, Buffer.from(canonicalReviewJson(payload)), signer).toString('base64'),
  };
}

function seedStore() {
  mkdirSync(join(process.cwd(), '.data'), { recursive: true });
  const approval = structuredClone(launch.approvalRecord);
  const record = structuredClone(launch);
  record.approvalRecord = approval;
  record.approvalQueue = approval;
  writeFileSync(storePath, JSON.stringify({
    version: 1,
    updatedAt: '2026-12-19T12:00:00.000Z',
    launches: [record],
    approvals: [approval],
    codexHandoffs: [],
    auditEvents: [],
    marketingReviewers: [reviewer],
  }));
}

function readStore() {
  return JSON.parse(readFileSync(storePath, 'utf8'));
}

function rejectedByService(review, actorEmail = reviewerId) {
  return decideEACPApproval(launchId, 'approved', 'untrusted display name', '', undefined, {
    actorEmail,
    independentReview: review,
  });
}

test('approval service rejects marketing release even when the caller omits candidate binding', async t => {
  t.after(() => { try { rmSync(storePath); } catch {} });
  seedStore();
  const saved = readStore();
  delete saved.launches[0].releaseBinding;
  delete saved.launches[0].approvalRecord.releaseBinding;
  saved.launches[0].approvalRecord.independentReviewRequired = true;
  saved.launches[0].approvalQueue = structuredClone(saved.launches[0].approvalRecord);
  delete saved.approvals[0].releaseBinding;
  saved.approvals[0].independentReviewRequired = true;
  writeFileSync(storePath, JSON.stringify(saved));

  await assert.rejects(
    decideEACPApproval(launchId, 'approved', 'Reviewer', '', undefined, { actorEmail: reviewerId }),
    error => error.code === 'EACP_MARKETING_CANDIDATE_BINDING_REQUIRED',
  );
  assert.equal(readStore().launches[0].status, 'under-review');
});

test('EACP approval mutation rejects forged or unbound candidate attestations and persists only valid approval', async t => {
  t.after(() => { try { rmSync(storePath); } catch {} });

  seedStore();
  await assert.rejects(rejectedByService(undefined), error => error.code === 'EACP_MARKETING_SIGNATURE_REQUIRED');
  await assert.rejects(rejectedByService(signedReview(statement({ candidate: { ...expectedCandidate, commitSha: '0'.repeat(40) } }))), error => error.code === 'EACP_MARKETING_SIGNATURE_BINDING_MISMATCH');
  await assert.rejects(rejectedByService(signedReview(statement(), generateKeyPairSync('ed25519').privateKey)), error => error.code === 'EACP_MARKETING_SIGNATURE_INVALID');
  await assert.rejects(rejectedByService(signedReview(), 'intruder@example.invalid'), error => error.code === 'EACP_MARKETING_BINDING_MISMATCH' || error.code === 'EACP_MARKETING_SIGNATURE_BINDING_MISMATCH');
  await assert.rejects(rejectedByService(signedReview(statement({ candidate: { ...expectedCandidate, deploymentId: 'dpl_wrong' } }))), error => error.code === 'EACP_MARKETING_SIGNATURE_BINDING_MISMATCH');
  assert.equal(readStore().launches[0].status, 'under-review');

  const result = await rejectedByService(signedReview());
  const saved = readStore();
  assert.equal(result.status, 'approved');
  assert.equal(saved.launches[0].status, 'approved');
  assert.equal(saved.approvals[0].reviewerName, reviewerId);
  assert.equal(saved.launches[0].independentReview.publicKeyFingerprint, fingerprint);
  assert.equal(saved.launches[0].independentReview.statement.candidate.commitSha, binding.commitSha);
  assert.equal(saved.auditEvents.some(event => event.type === 'marketing-independent-review-verified'), true);
});
