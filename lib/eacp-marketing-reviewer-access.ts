import { loadTrustedMarketingReviewers, verifyCandidateBoundMarketingApproval } from '@/lib/eacp-marketing-review.mjs';
import { parseMarketingReviewerInvitation } from '@/lib/eacp-marketing-reviewer-invitation.mjs';
import { factoryPreviewStoreFromEnvironment } from '@/lib/factory-synthetic-project-store-loader.mjs';
import { resolveFactoryPreviewOrganizationId } from '@/lib/factory-synthetic-project-access.mjs';
import type { EACPStoreContext } from '@/lib/eacp-store';

type MarketingReviewerAssignmentRow = {
  assignment_id: string;
  launch_id: string;
  reviewer_email: string;
  key_id: string;
  public_key_fingerprint: string;
  prepared_by: string;
  candidate_json: {
    repository: string;
    branch: string;
    commitSha: string;
    deploymentId: string;
    deploymentUrl: string;
  };
  evidence_json: Record<string, unknown>;
  status: string;
  accepted_at: string;
};

export { parseMarketingReviewerInvitation } from '@/lib/eacp-marketing-reviewer-invitation.mjs';

export async function claimMarketingReviewerInvitation(token: string, reviewerEmail: string) {
  if (!loadTrustedMarketingReviewers().some((reviewer) => reviewer.reviewerId === reviewerEmail.trim().toLowerCase())) {
    throw Object.assign(new Error('Reviewer identity is no longer trusted.'), { status: 403 });
  }
  const invitation = parseMarketingReviewerInvitation(token);
  if (!invitation) throw Object.assign(new Error('Reviewer invitation is invalid or expired.'), { status: 403 });
  const organizationId = resolveFactoryPreviewOrganizationId(invitation.sourceOrganizationId);
  const store = await factoryPreviewStoreFromEnvironment();
  try {
    return await store.claimMarketingReviewAssignment(
      { organizationId, actor: { email: reviewerEmail.trim().toLowerCase() } },
      invitation.assignmentId,
      invitation.invitationHash,
    );
  } finally { await store.close(); }
}

export async function listMarketingReviewerAssignments(context: EACPStoreContext) {
  const store = await factoryPreviewStoreFromEnvironment();
  try { return await store.listMarketingReviewAssignments(context); }
  finally { await store.close(); }
}

export async function submitMarketingReviewerDecision(
  context: EACPStoreContext,
  assignmentId: string,
  attestation: unknown,
) {
  const statement = attestation && typeof attestation === 'object'
    ? (attestation as { statement?: { version?: unknown } }).statement
    : undefined;
  if (statement?.version !== 'ea-guard-marketing-review/v2') {
    throw Object.assign(new Error('Use the reviewer kit to sign the completed checklist and selected decision.'), { status: 400 });
  }
  const assignments = await listMarketingReviewerAssignments(context);
  const assignment = (assignments as MarketingReviewerAssignmentRow[]).find((item) => item.assignment_id === assignmentId);
  if (!assignment || assignment.status !== 'enrolled') throw Object.assign(new Error('This assignment is unavailable.'), { status: 404 });
  const trustedReviewers = loadTrustedMarketingReviewers();
  const verified = verifyCandidateBoundMarketingApproval({
    launch: { id: assignment.launch_id, releaseBinding: { ...assignment.candidate_json, preparedBy: assignment.prepared_by } },
    attestation,
    actorEmail: context.actor.email,
    registeredReviewers: [{
      reviewerId: assignment.reviewer_email,
      keyId: assignment.key_id,
      publicKeyFingerprint: assignment.public_key_fingerprint,
      status: 'active',
      registeredAt: assignment.accepted_at,
      registeredBy: assignment.reviewer_email,
    }],
    trustedReviewers,
  });
  const store = await factoryPreviewStoreFromEnvironment();
  try {
    return await store.submitMarketingReviewDecision(context, assignmentId, {
      attestation,
      statementSha256: verified.statementSha256,
      signatureSha256: verified.signatureSha256,
      verifiedAt: verified.verifiedAt,
    });
  } finally { await store.close(); }
}
