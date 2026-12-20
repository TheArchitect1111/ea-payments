import { randomUUID } from 'node:crypto';
import {
  createMarketingReviewerRegistration,
  loadTrustedMarketingReviewers,
} from './eacp-marketing-review.mjs';
import {
  readEACPStore,
  updateEACPStore,
  type EACPStoreContext,
  type EACPMarketingReviewerRecord,
} from './eacp-store';

export async function listEACPMarketingReviewers(context?: EACPStoreContext) {
  const store = await readEACPStore(context);
  return store.marketingReviewers ?? [];
}

export async function registerEACPMarketingReviewer(
  actorEmail: string,
  keyId: string,
  context?: EACPStoreContext,
): Promise<EACPMarketingReviewerRecord> {
  const trustedReviewers = loadTrustedMarketingReviewers();
  let result: EACPMarketingReviewerRecord | undefined;
  await updateEACPStore((store) => {
    const current = store.marketingReviewers ?? [];
    const registration = createMarketingReviewerRegistration({
      actorEmail,
      keyId,
      trustedReviewers,
      existingReviewers: current,
    }) as EACPMarketingReviewerRecord;
    const existing = current.find(item => item.reviewerId === registration.reviewerId && item.status === 'active');
    if (existing) {
      result = existing;
      return false;
    }
    store.marketingReviewers = [registration, ...current.filter(item => item.reviewerId !== registration.reviewerId)];
    store.auditEvents.push({
      id: `audit-${randomUUID()}`,
      launchId: 'eacp-governance',
      type: 'marketing-reviewer-registered',
      label: 'Marketing reviewer registered',
      detail: `Registered trusted reviewer key ${registration.keyId} (${registration.publicKeyFingerprint}).`,
      actor: registration.reviewerId,
      createdAt: registration.registeredAt,
    });
    result = registration;
  }, context);
  if (!result) throw new Error('Marketing reviewer registration was not persisted.');
  return result;
}
