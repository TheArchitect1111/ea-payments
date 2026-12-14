/**
 * Sync Stripe subscription state → Airtable org billing fields + module entitlements.
 */

import type Stripe from 'stripe';
import {
  listEntitlementsForOrg,
  upsertEntitlement,
  type EntitlementStatus,
} from '@/lib/entitlements';
import {
  findOrganizationByPortalSlug,
  findOrganizationByStripeCustomerId,
  getOrganizationById,
  updateOrganizationBilling,
} from '@/lib/organizations';
import { emitPulseEvent } from '@/lib/pulse-bus';
import {
  getSubscriptionPlan,
  subscriptionIdFromInvoice,
  subscriptionStatusIsActive,
  type SubscriptionPlanId,
} from '@/lib/subscription-catalog';
import type { ModuleId } from '@/lib/modules/registry';
import { findPortalClientByEmail } from '@/lib/airtable';

export type SubscriptionContext = {
  organizationId: string;
  portalSlug?: string;
  planId: SubscriptionPlanId;
  stripeCustomerId: string;
  stripeSubscriptionId: string;
  status: string;
};

export async function resolveOrganizationIdForSubscription(input: {
  organizationId?: string;
  portalSlug?: string;
  email?: string;
  stripeCustomerId?: string;
}): Promise<string | null> {
  if (input.organizationId && !input.organizationId.startsWith('org_')) {
    return input.organizationId;
  }

  if (input.stripeCustomerId) {
    const org = await findOrganizationByStripeCustomerId(input.stripeCustomerId);
    if (org) return org.id;
  }

  if (input.portalSlug) {
    const org = await findOrganizationByPortalSlug(input.portalSlug);
    if (org) return org.id;
  }

  if (input.email) {
    const client = await findPortalClientByEmail(input.email);
    if (client.ok && client.slug) {
      const org = await findOrganizationByPortalSlug(client.slug);
      if (org) return org.id;
    }
  }

  return null;
}

/** Persist and verify the exact subscription-owned state without altering manual grants.
 * A downgrade must suspend old subscription modules as well as the current plan.
 * Any missing, duplicate or mismatched write is retryable failure, not success.
 */
export async function applySubscriptionEntitlements(
  organizationId: string,
  planId: SubscriptionPlanId,
  subscriptionStatus: string,
): Promise<void> {
  if (organizationId.startsWith('org_')) return;
  const plan = getSubscriptionPlan(planId);
  if (!plan) return;
  const active = subscriptionStatusIsActive(subscriptionStatus);
  const status: EntitlementStatus = subscriptionStatus === 'trialing' ? 'trial' : active ? 'active' : 'suspended';
  const existing = await listEntitlementsForOrg(organizationId);
  const prior = new Map<ModuleId, (typeof existing)[number]>();
  for (const row of existing) {
    if (row.organizationId !== organizationId || prior.has(row.moduleId)) throw new Error('Ambiguous entitlement ownership');
    prior.set(row.moduleId, row);
  }
  const desired = new Map<ModuleId, EntitlementStatus>();
  for (const moduleId of plan.moduleIds) {
    if (prior.get(moduleId)?.source !== 'manual') desired.set(moduleId, status);
  }
  for (const row of existing) {
    if (row.source === 'subscription' && !desired.has(row.moduleId)) desired.set(row.moduleId, 'suspended');
  }
  for (const [moduleId, next] of desired) {
    const current = prior.get(moduleId);
    if (current?.source === 'subscription' && current.status === next) continue;
    const saved = await upsertEntitlement({ organizationId, moduleId, status: next, source: 'subscription' });
    if (!saved || saved.organizationId !== organizationId || saved.moduleId !== moduleId ||
        saved.status !== next || saved.source !== 'subscription') throw new Error('Subscription entitlement write failed');
  }
  const actual = await listEntitlementsForOrg(organizationId);
  for (const [moduleId, next] of desired) {
    const matches = actual.filter(row => row.moduleId === moduleId && row.organizationId === organizationId);
    if (matches.length !== 1 || matches[0].source !== 'subscription' || matches[0].status !== next)
      throw new Error('Subscription entitlement read-back failed');
  }
}

export async function suspendAllSubscriptionEntitlements(
  organizationId: string,
): Promise<void> {
  if (organizationId.startsWith('org_')) return;
  const existing = await listEntitlementsForOrg(organizationId);
  for (const row of existing.filter(row => row.source === 'subscription' && row.status !== 'suspended')) {
    const saved = await upsertEntitlement({organizationId,moduleId:row.moduleId,status:'suspended',source:'subscription'});
    if (!saved || saved.status !== 'suspended' || saved.source !== 'subscription') throw new Error('Subscription suspension failed');
  }
  const actual = await listEntitlementsForOrg(organizationId);
  if (actual.some(row => row.source === 'subscription' && row.status !== 'suspended') ||
      existing.some(row => row.source === 'subscription' && !actual.some(next => next.moduleId === row.moduleId && next.source === 'subscription' && next.status === 'suspended')))
    throw new Error('Subscription suspension read-back failed');
}

export async function persistSubscriptionBilling(
  organizationId: string,
  input: {
    stripeCustomerId: string;
    stripeSubscriptionId: string;
    planId: SubscriptionPlanId;
    status: string;
  },
): Promise<void> {
  if (organizationId.startsWith('org_')) return;

  const updated = await updateOrganizationBilling(organizationId, {
    stripeCustomerId: input.stripeCustomerId,
    stripeSubscriptionId: input.stripeSubscriptionId,
    subscriptionPlanId: input.planId,
    subscriptionStatus: input.status,
  });
  if (!updated || updated.id !== organizationId || updated.stripeCustomerId !== input.stripeCustomerId ||
      updated.stripeSubscriptionId !== input.stripeSubscriptionId ||
      updated.subscriptionPlanId !== input.planId || updated.subscriptionStatus !== input.status)
    throw new Error('Subscription billing write failed');
}

export async function handleSubscriptionLifecycle(
  subscription: Stripe.Subscription,
  eventType: string,
): Promise<void> {
  const meta = subscription.metadata ?? {};
  const planId = (meta.planId ?? meta.subscriptionPlanId) as SubscriptionPlanId;
  const customerId =
    typeof subscription.customer === 'string'
      ? subscription.customer
      : subscription.customer?.id ?? '';

  const organizationId = await resolveOrganizationIdForSubscription({
    organizationId: meta.organizationId,
    portalSlug: meta.portalSlug,
    email: meta.clientEmail,
    stripeCustomerId: customerId,
  });

  if (!organizationId || !planId || !getSubscriptionPlan(planId)) {
    console.error('Subscription lifecycle: missing org or plan', {
      eventType,
      subscriptionId: subscription.id,
      organizationId,
      planId,
    });
    return;
  }

  await persistSubscriptionBilling(organizationId, {
    stripeCustomerId: customerId,
    stripeSubscriptionId: subscription.id,
    planId,
    status: subscription.status,
  });

  await applySubscriptionEntitlements(organizationId, planId, subscription.status);

  const org = await getOrganizationById(organizationId);
  const portalSlug = org?.portalSlug ?? meta.portalSlug;

  // The subscription reconciliation above is authoritative. Package backfill
  // must not reclassify these rows or replace the specific purchased plan.

  const pulseType =
    subscription.status === 'active'
      ? 'subscription.active'
      : subscription.status === 'trialing'
        ? 'subscription.trialing'
        : subscription.status === 'canceled'
          ? 'subscription.canceled'
          : subscription.status === 'unpaid'
            ? 'subscription.unpaid'
            : subscription.status === 'past_due'
              ? 'subscription.past_due'
              : 'subscription.canceled';

  await emitPulseEvent({
    product: 'ea-platform',
    type: pulseType,
    title: `Subscription ${subscription.status} — ${planId}`,
    detail: organizationId,
    priority: subscription.status === 'active' ? 'low' : 'high',
    href: portalSlug ? `/portal/${portalSlug}` : '/admin/dashboard',
    tenantId: portalSlug,
    metadata: {
      stripeSubscriptionId: subscription.id,
      planId,
      eventType,
    },
  });
}

export async function handleInvoicePaid(invoice: Stripe.Invoice): Promise<void> {
  const subscriptionId = subscriptionIdFromInvoice(invoice);

  if (!subscriptionId) return;

  const customerId =
    typeof invoice.customer === 'string' ? invoice.customer : invoice.customer?.id ?? '';

  const organizationId = await resolveOrganizationIdForSubscription({
    stripeCustomerId: customerId,
  });

  if (!organizationId) return;

  await emitPulseEvent({
    product: 'ea-platform',
    type: 'subscription.invoice.paid',
    title: `Invoice paid — ${organizationId}`,
    detail: invoice.id,
    priority: 'low',
    href: '/admin/dashboard',
    metadata: { invoiceId: invoice.id, subscriptionId },
  });
}
