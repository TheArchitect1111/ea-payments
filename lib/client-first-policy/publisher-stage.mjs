import { randomUUID } from 'node:crypto';
import { gateProposalRelease } from './release-gate.mjs';
import { readReviewedProposalEmail } from './publisher-envelope.mjs';

const syntheticMailbox = /^[^@]+@example\.invalid$/iu;
const same = (a,b,keys) => keys.every(k => a?.[k] === b?.[k]);
const coordinates = ['organizationId','commit','host','channel'];
const receiptKeys = [...coordinates,'proposalId','revision','artifactSha256','proposalSha256','reviewId','mode','deliveryEnabled','envelopeBase64'];
const blocked = code => ({ status:'BLOCKED', errors:[code] });

/**
 * Pure compare-and-stage calculation for one isolated synthetic Preview slot.
 * Invoke inside the existing tenant-scoped Preview CAS mutator, with a scope
 * resolved from active existing authorization and the candidate + existing
 * receipt loaded from its versioned snapshot (never from HTTP input). Persist
 * only STAGED_NO_DELIVERY with changed=true, validate authoritative readback,
 * and re-read on CAS conflict. This module registers no route or storage key,
 * starts no worker, and cannot authorize commercial publishing.
 */
export async function stageSyntheticPublisherIntent({
  scope, request, candidate, existing, newId = randomUUID,
}) {
  if (scope?.kind !== 'authorized-synthetic-preview' ||
      !['admin','ctp'].includes(scope.channel) || !scope.organizationId ||
      !/^[a-f0-9]{40}$/u.test(scope.commit ?? '') ||
      !/^[a-z0-9.-]+\.vercel\.app$/u.test(scope.host ?? '') ||
      typeof scope.actorId !== 'string' || !scope.actorId ||
      typeof scope.reviewerId !== 'string' || !scope.reviewerId ||
      scope.actorId.trim().toLowerCase() === scope.reviewerId.trim().toLowerCase()) return blocked('PUBLISHER_AUTHORIZATION_REQUIRED');
  if (!same(candidate,scope,coordinates) || candidate?.proposal?.authorId !== scope.actorId ||
      candidate?.review?.reviewerId !== scope.reviewerId ||
      typeof candidate.review.id !== 'string' || !candidate.review.id) return blocked('PUBLISHER_AUTHORIZATION_REQUIRED');

  let staged;
  let rejected;
  const result = await gateProposalRelease(request,{
    authorize:async () => scope,
    loadRevision:async () => candidate,
    queueExistingApproval:async queued => {
      let envelope;
      try {
        envelope = readReviewedProposalEmail(queued.artifactBytes,{...queued,channel:scope.channel});
      } catch {
        rejected = 'PUBLISHER_ENVELOPE_NOT_APPROVED';
        return {accepted:false};
      }
      if (![envelope.from,envelope.to,envelope.replyTo].every(v => v === null || syntheticMailbox.test(v))) {
        rejected = 'PUBLISHER_SYNTHETIC_DESTINATION_REQUIRED';
        return {accepted:false};
      }
      const stagedData = {
        organizationId:queued.organizationId,commit:scope.commit,host:scope.host,channel:scope.channel,
        proposalId:queued.proposalId,revision:queued.revision,artifactSha256:queued.artifactSha256,
        proposalSha256:queued.proposalSha256,reviewId:candidate.review.id,
        mode:'STAGED_NO_DELIVERY',deliveryEnabled:false,envelopeBase64:queued.artifactBytes.toString('base64'),
      };
      if (existing && (!same(existing,stagedData,receiptKeys) || typeof existing.id !== 'string' || !existing.id)) {
        rejected = 'PUBLISHER_EXISTING_RECEIPT_CONFLICT';
        return {accepted:false};
      }
      staged = existing ? {...stagedData,id:existing.id} : {...stagedData,id:newId()};
      return {accepted:true,receiptId:staged.id};
    },
  });
  if (rejected) return blocked(rejected);
  if (result.status !== 'QUEUED_FOR_EXISTING_APPROVAL' || !staged) return result;
  return { status:'STAGED_NO_DELIVERY', changed:!existing, receipt:staged };
}
