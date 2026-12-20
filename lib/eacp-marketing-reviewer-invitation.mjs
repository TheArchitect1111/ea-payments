import { createHash, randomBytes, randomUUID } from 'node:crypto';

const SOURCE_ORG = /^rec[A-Za-z0-9]{3,}$/;
const ASSIGNMENT_ID = /^[0-9a-f-]{36}$/i;
const SECRET = /^[A-Za-z0-9_-]{43}$/;

export function createMarketingReviewerInvitation(sourceOrganizationId) {
  if (!SOURCE_ORG.test(sourceOrganizationId ?? '')) throw new Error('A persisted EA organization is required.');
  const assignmentId = randomUUID();
  const secret = randomBytes(32).toString('base64url');
  return {
    assignmentId,
    invitationToken: `${sourceOrganizationId}.${assignmentId}.${secret}`,
    invitationHash: createHash('sha256').update(secret).digest('hex'),
  };
}

export function parseMarketingReviewerInvitation(token) {
  const [sourceOrganizationId, assignmentId, secret, extra] = String(token ?? '').split('.');
  if (extra !== undefined || !SOURCE_ORG.test(sourceOrganizationId ?? '') ||
      !ASSIGNMENT_ID.test(assignmentId ?? '') || !SECRET.test(secret ?? '')) return null;
  return {
    sourceOrganizationId,
    assignmentId,
    invitationHash: createHash('sha256').update(secret).digest('hex'),
  };
}
