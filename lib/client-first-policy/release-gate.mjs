import { reviewProposal } from './gate.mjs';

const hasText = value => typeof value === 'string' && value.trim() !== '';
const blocked = (...errors) => ({ status: 'BLOCKED', errors });

/**
 * Server-side adapter for an existing approval/send path.
 * Callbacks are trusted application code, not supplied by a user or job payload.
 * authorize must keep the original publisher's ACL/tenant checks. loadRevision
 * must use the authorized scope and return the saved proposal + independent
 * review + complete immutable outgoing envelope, encoded as bytes. The envelope
 * includes recipient and commercial-facing payload, not merely a preview PDF.
 * queueExistingApproval must durably compare-and-queue the same revision/digest
 * using its existing idempotency/approval path; do not send mail directly here.
 */
export async function gateProposalRelease(request, adapters) {
  const { proposalId, revision } = request ?? {};
  if (![proposalId, revision].every(hasText) || !adapters ||
      !['authorize','loadRevision','queueExistingApproval'].every(key => typeof adapters[key] === 'function')) {
    return blocked('PROPOSAL_RELEASE_INPUT_INVALID');
  }

  let approvedScope, row;
  try {
    approvedScope = await adapters.authorize();
    if (!hasText(approvedScope?.organizationId) || !hasText(approvedScope?.actorId)) {
      return blocked('PROPOSAL_RELEASE_ACCESS_DENIED');
    }
    row = await adapters.loadRevision({ organizationId: approvedScope.organizationId, proposalId, revision });
  } catch {
    return blocked('PROPOSAL_RELEASE_EVIDENCE_UNAVAILABLE');
  }

  if (row?.organizationId !== approvedScope.organizationId || row?.proposal?.id !== proposalId ||
      row?.proposal?.revision !== revision || !ArrayBuffer.isView(row?.artifactBytes)) {
    return blocked('PROPOSAL_RELEASE_REVISION_NOT_FOUND');
  }
  // Copy from the trusted loader. Request JSON cannot provide new final bytes.
  const artifactBytes = Buffer.from(new Uint8Array(row.artifactBytes.buffer, row.artifactBytes.byteOffset, row.artifactBytes.byteLength));
  const result = reviewProposal(row.proposal, { review: row.review, artifactBytes });
  if (result.status !== 'READY_FOR_EXISTING_APPROVAL') return blocked(...result.errors, 'PROPOSAL_RELEASE_PREFLIGHT_REQUIRED');

  // Existing approval adapter owns idempotency and atomic compare-and-queue.
  // Propagate unknown queue failures so the caller reconciles before any retry.
  const queued = await adapters.queueExistingApproval({
    organizationId: approvedScope.organizationId, actorId: approvedScope.actorId, proposalId, revision,
    artifactBytes, artifactSha256: result.artifactSha256, proposalSha256: result.proposalSha256,
  });
  return queued?.accepted === true && hasText(queued.receiptId)
    ? { status: 'QUEUED_FOR_EXISTING_APPROVAL', receiptId: queued.receiptId }
    : blocked('PROPOSAL_RELEASE_QUEUE_NOT_CONFIRMED');
}
