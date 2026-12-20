import { createHash, createPublicKey, verify } from 'node:crypto';

const REVIEW_VERSION = 'ea-guard-marketing-review/v1';
const REVIEW_VERSION_WITH_CHECKLIST = 'ea-guard-marketing-review/v2';
const MAX_REVIEW_AGE_MS = 24 * 60 * 60 * 1000;
const FUTURE_SKEW_MS = 5 * 60 * 1000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const KEY_ID = /^[A-Za-z0-9._:-]{1,96}$/;
const STATEMENT_KEYS = ['candidate', 'decision', 'keyId', 'launchId', 'reviewedAt', 'reviewerId', 'version'];
const CANDIDATE_KEYS = ['branch', 'commitSha', 'deploymentId', 'deploymentUrl', 'repository'];
const V2_STATEMENT_KEYS = [...STATEMENT_KEYS, 'review'];
const REVIEW_CHECK_IDS = ['candidate-binding', 'all-offerings', 'primary-actions', 'responsive-mobile', 'accessibility', 'content-accuracy', 'contact-inquiry', 'security-scope'];
const REVIEW_DECISIONS = new Set(['approved', 'rejected', 'revision-requested']);

/**
 * @typedef {{ reviewerId: string, keyId: string, publicKeyFingerprint: string, status: 'active', registeredAt: string, registeredBy: string }} RegisteredMarketingReviewer
 * @typedef {{ reviewerId: string, keyId: string, publicKeyFingerprint: string, publicKey: import('node:crypto').KeyObject }} TrustedMarketingReviewer
 */

export class EACPMarketingReviewError extends Error {
  constructor(code, status, message) {
    super(message);
    this.name = 'EACPMarketingReviewError';
    this.code = code;
    this.status = status;
  }
}

export function validateEACPReleaseBinding(binding) {
  const invalid = [];
  if (typeof binding?.repository !== 'string' || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(binding.repository.trim())) invalid.push('repository');
  if (typeof binding?.branch !== 'string' || !/^[A-Za-z0-9._/-]{1,160}$/.test(binding.branch.trim())) invalid.push('branch');
  if (typeof binding?.commitSha !== 'string' || !/^[a-f0-9]{40}$/i.test(binding.commitSha.trim())) invalid.push('commitSha');
  if (typeof binding?.deploymentId !== 'string' || !/^[A-Za-z0-9_-]{4,128}$/.test(binding.deploymentId.trim())) invalid.push('deploymentId');
  if (typeof binding?.deploymentUrl !== 'string') {
    invalid.push('deploymentUrl');
  } else {
    try {
      const url = new URL(binding.deploymentUrl);
      const host = url.hostname.toLowerCase();
      const allowedHost = host.endsWith('.vercel.app') || host === 'efficiencyarchitects.online' || host.endsWith('.efficiencyarchitects.online');
      if (url.protocol !== 'https:' || !allowedHost || url.username || url.password || url.search || url.hash) invalid.push('deploymentUrl');
    } catch {
      invalid.push('deploymentUrl');
    }
  }
  return invalid;
}

/**
 * Marketing website releases are release approvals even if a caller omits the
 * optional candidate pins. Inspect the persisted launch fields and any prior
 * policy marker so alternate launch creation routes cannot downgrade the gate.
 */
export function isMarketingReleaseApprovalRequired(launch) {
  if (launch?.releaseBinding || launch?.approvalRecord?.independentReviewRequired ||
      launch?.approvalQueue?.independentReviewRequired) return true;
  const purpose = [launch?.goal, launch?.deliverable, launch?.notes].filter(value => typeof value === 'string').join(' ').toLowerCase();
  return /\bmarketing\b/.test(purpose) && /\b(?:website|web site|storefront)\b/.test(purpose) &&
    /\b(?:public|launch|release)\b/.test(purpose);
}

export function requireMarketingCandidateBinding(launch) {
  if (!launch?.releaseBinding) {
    fail('EACP_MARKETING_CANDIDATE_BINDING_REQUIRED', 409,
      'Marketing website release approval requires an exact repository, commit, and protected Preview deployment binding.');
  }
}

function fail(code, status, message) {
  throw new EACPMarketingReviewError(code, status, message);
}

export function canonicalReviewJson(value) {
  return JSON.stringify(canonicalize(value));
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalize(value[key])]));
  }
  return value;
}

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function publicKeyFingerprint(key) {
  return `sha256:${createHash('sha256').update(key.export({ type: 'spki', format: 'der' })).digest('hex')}`;
}

/** @returns {TrustedMarketingReviewer[]} */
export function loadTrustedMarketingReviewers(environment = process.env) {
  const raw = environment.EA_GUARD_MARKETING_TRUSTED_REVIEWERS_JSON?.trim();
  if (!raw) fail('EACP_MARKETING_TRUST_NOT_CONFIGURED', 503, 'Marketing reviewer trust is not configured.');

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    fail('EACP_MARKETING_TRUST_INVALID', 503, 'Marketing reviewer trust configuration is invalid.');
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    fail('EACP_MARKETING_TRUST_INVALID', 503, 'Marketing reviewer trust configuration is invalid.');
  }

  const seen = new Set();
  return parsed.map(entry => {
    const reviewerId = normalizeEmail(entry?.reviewerId);
    const keyId = typeof entry?.keyId === 'string' ? entry.keyId.trim() : '';
    if (!EMAIL.test(reviewerId) || !KEY_ID.test(keyId) || typeof entry?.publicKeyPem !== 'string' || entry.active !== true) {
      fail('EACP_MARKETING_TRUST_INVALID', 503, 'Marketing reviewer trust configuration is invalid.');
    }
    const identity = `${reviewerId}\n${keyId}`;
    if (seen.has(identity)) fail('EACP_MARKETING_TRUST_INVALID', 503, 'Marketing reviewer trust configuration is invalid.');
    seen.add(identity);

    let publicKey;
    try {
      publicKey = createPublicKey(entry.publicKeyPem.replaceAll('\\n', '\n'));
    } catch {
      fail('EACP_MARKETING_TRUST_INVALID', 503, 'Marketing reviewer trust configuration is invalid.');
    }
    if (publicKey.asymmetricKeyType !== 'ed25519') {
      fail('EACP_MARKETING_TRUST_INVALID', 503, 'Marketing reviewer trust configuration is invalid.');
    }
    return { reviewerId, keyId, publicKey, publicKeyFingerprint: publicKeyFingerprint(publicKey) };
  });
}

/** @param {{ actorEmail: string, keyId: string, trustedReviewers: TrustedMarketingReviewer[], existingReviewers?: RegisteredMarketingReviewer[], now?: Date }} input */
export function createMarketingReviewerRegistration({ actorEmail, keyId, trustedReviewers, existingReviewers = [], now = new Date() }) {
  const reviewerId = normalizeEmail(actorEmail);
  const normalizedKeyId = typeof keyId === 'string' ? keyId.trim() : '';
  if (!EMAIL.test(reviewerId) || !KEY_ID.test(normalizedKeyId)) {
    fail('EACP_MARKETING_REVIEWER_UNAUTHORIZED', 403, 'This account is not authorized to register the requested marketing reviewer key.');
  }
  const trusted = trustedReviewers.find(item => item.reviewerId === reviewerId && item.keyId === normalizedKeyId);
  if (!trusted) {
    fail('EACP_MARKETING_REVIEWER_UNAUTHORIZED', 403, 'This account is not authorized to register the requested marketing reviewer key.');
  }

  const existing = existingReviewers.find(item => normalizeEmail(item.reviewerId) === reviewerId && item.status === 'active');
  if (existing) {
    if (existing.keyId === normalizedKeyId && existing.publicKeyFingerprint === trusted.publicKeyFingerprint) return existing;
    fail('EACP_MARKETING_KEY_ROTATION_REQUIRED', 409, 'An active reviewer registration exists with a different key. Use the approved key-rotation process.');
  }

  return {
    reviewerId,
    keyId: normalizedKeyId,
    publicKeyFingerprint: trusted.publicKeyFingerprint,
    status: 'active',
    registeredAt: now.toISOString(),
    registeredBy: reviewerId,
  };
}

/** @param {{ launch: { id: string, releaseBinding?: { repository: string, branch: string, commitSha: string, deploymentId: string, deploymentUrl: string, preparedBy: string } }, attestation: unknown, actorEmail?: string, registeredReviewers?: RegisteredMarketingReviewer[], trustedReviewers: TrustedMarketingReviewer[], now?: Date }} input */
export function verifyCandidateBoundMarketingApproval({
  launch,
  attestation,
  actorEmail,
  registeredReviewers = [],
  trustedReviewers,
  now = new Date(),
}) {
  const binding = launch?.releaseBinding;
  if (!binding) {
    fail('EACP_MARKETING_CANDIDATE_BINDING_REQUIRED', 409,
      'Marketing website release approval requires an exact repository, commit, and protected Preview deployment binding.');
  }
  if (!attestation || typeof attestation !== 'object') {
    fail('EACP_MARKETING_SIGNATURE_REQUIRED', 409, 'A valid independent EA Guard signature is required before approving this candidate.');
  }

  const statement = attestation.statement;
  const v1 = statement?.version === REVIEW_VERSION;
  const v2 = statement?.version === REVIEW_VERSION_WITH_CHECKLIST;
  if (!statement || typeof statement !== 'object' || Array.isArray(statement) ||
      !(v1 && hasExactKeys(statement, STATEMENT_KEYS)) && !(v2 && hasExactKeys(statement, V2_STATEMENT_KEYS))) {
    fail('EACP_MARKETING_SIGNATURE_INVALID', 403, 'The independent EA Guard signature could not be verified.');
  }
  if (v2) validateSignedReview(statement.review, statement.decision);
  const candidate = statement.candidate;
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate) || !hasExactKeys(candidate, CANDIDATE_KEYS)) {
    fail('EACP_MARKETING_SIGNATURE_INVALID', 403, 'The independent EA Guard signature could not be verified.');
  }

  const expectedCandidate = {
    repository: binding.repository,
    branch: binding.branch,
    commitSha: binding.commitSha,
    deploymentId: binding.deploymentId,
    deploymentUrl: binding.deploymentUrl,
  };
  const reviewerId = normalizeEmail(statement.reviewerId);
  const actor = normalizeEmail(actorEmail);
  const keyId = typeof statement.keyId === 'string' ? statement.keyId.trim() : '';
  const createdBy = normalizeEmail(binding.preparedBy);
  if (!EMAIL.test(createdBy) || !REVIEW_DECISIONS.has(statement.decision) || (v1 && statement.decision !== 'approved') ||
      statement.launchId !== launch.id ||
      canonicalReviewJson(candidate) !== canonicalReviewJson(expectedCandidate) || !EMAIL.test(reviewerId) ||
      reviewerId !== actor || reviewerId === createdBy || !KEY_ID.test(keyId)) {
    fail('EACP_MARKETING_SIGNATURE_BINDING_MISMATCH', 409, 'The signed review does not match this candidate, deployment, or independent reviewer.');
  }

  const reviewedAt = typeof statement.reviewedAt === 'string' ? Date.parse(statement.reviewedAt) : NaN;
  if (!Number.isFinite(reviewedAt) || new Date(reviewedAt).toISOString() !== statement.reviewedAt ||
      reviewedAt > now.getTime() + FUTURE_SKEW_MS || now.getTime() - reviewedAt > MAX_REVIEW_AGE_MS) {
    fail('EACP_MARKETING_SIGNATURE_EXPIRED', 409, 'The signed review is expired or has an invalid timestamp.');
  }

  const registered = registeredReviewers.find(item => normalizeEmail(item.reviewerId) === reviewerId && item.keyId === keyId && item.status === 'active');
  const trusted = trustedReviewers.find(item => item.reviewerId === reviewerId && item.keyId === keyId);
  if (!registered || !trusted || registered.publicKeyFingerprint !== trusted.publicKeyFingerprint) {
    fail('EACP_MARKETING_REVIEWER_UNAUTHORIZED', 403, 'The reviewer or signing key is not registered and trusted.');
  }

  const encodedSignature = attestation.signature;
  if (typeof encodedSignature !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(encodedSignature)) {
    fail('EACP_MARKETING_SIGNATURE_INVALID', 403, 'The independent EA Guard signature could not be verified.');
  }
  const signature = Buffer.from(encodedSignature, 'base64');
  if (signature.length !== 64 || signature.toString('base64') !== encodedSignature) {
    fail('EACP_MARKETING_SIGNATURE_INVALID', 403, 'The independent EA Guard signature could not be verified.');
  }
  if (!verify(null, Buffer.from(canonicalReviewJson(statement)), trusted.publicKey, signature)) {
    fail('EACP_MARKETING_SIGNATURE_INVALID', 403, 'The independent EA Guard signature could not be verified.');
  }

  const statementBytes = Buffer.from(canonicalReviewJson(statement));
  return {
    statement,
    signature: encodedSignature,
    statementSha256: createHash('sha256').update(statementBytes).digest('hex'),
    signatureSha256: createHash('sha256').update(signature).digest('hex'),
    reviewerId,
    keyId,
    publicKeyFingerprint: trusted.publicKeyFingerprint,
    verifiedAt: now.toISOString(),
  };
}

function validateSignedReview(review, decision) {
  if (!review || typeof review !== 'object' || Array.isArray(review) || !hasExactKeys(review, ['checks', 'summary']) ||
      !Array.isArray(review.checks) || review.checks.length !== REVIEW_CHECK_IDS.length ||
      typeof review.summary !== 'string' || review.summary.trim().length > 2000) {
    fail('EACP_MARKETING_REVIEW_CHECKLIST_INVALID', 400, 'Complete the reviewer checklist before signing a decision.');
  }
  const seen = new Set();
  for (const check of review.checks) {
    if (!check || typeof check !== 'object' || Array.isArray(check) || !hasExactKeys(check, ['id', 'result', 'note']) ||
        !REVIEW_CHECK_IDS.includes(check.id) || seen.has(check.id) ||
        !['pass', 'needs-correction', 'not-verified'].includes(check.result) ||
        typeof check.note !== 'string' || check.note.trim().length > 500) {
      fail('EACP_MARKETING_REVIEW_CHECKLIST_INVALID', 400, 'The reviewer checklist contains an invalid or incomplete item.');
    }
    seen.add(check.id);
  }
  if (seen.size !== REVIEW_CHECK_IDS.length ||
      decision === 'approved' && review.checks.some(check => check.result !== 'pass') ||
      decision !== 'approved' && !review.checks.some(check => check.result !== 'pass')) {
    fail('EACP_MARKETING_REVIEW_CHECKLIST_INVALID', 400, 'The checklist results do not support the selected decision.');
  }
}

function hasExactKeys(value, expected) {
  const actual = Object.keys(value).sort();
  return actual.length === expected.length && actual.every((key, index) => key === [...expected].sort()[index]);
}
