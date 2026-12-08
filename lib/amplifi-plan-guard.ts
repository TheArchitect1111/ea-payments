import type { PortalApiSession } from '@/lib/api/portal-route';
import { findOrganizationByPortalSlug, getOrganizationById } from '@/lib/organizations';
import { getAmplifiEntitlements, requireAmplifiCapability, type AmplifiCapability } from '@/lib/amplifi-entitlements';

async function resolveSubscription(session: PortalApiSession) {
  const org = session.orgId && !session.orgId.startsWith('org_')
    ? await getOrganizationById(session.orgId)
    : await findOrganizationByPortalSlug(session.slug);
  // Do not infer paid access solely from a stale plan ID or mismatched tenant.
  const matchesTenant = Boolean(org && org.portalSlug === session.slug);
  const subscriptionStatus = matchesTenant ? org?.subscriptionStatus : undefined;
  const active = subscriptionStatus === 'active' || subscriptionStatus === 'trialing';
  return {
    plan: getAmplifiEntitlements(matchesTenant && active ? org?.subscriptionPlanId : 'starter'),
    subscriptionStatus,
  };
}

export async function resolveAmplifiPlanForSession(session: PortalApiSession) {
  return (await resolveSubscription(session)).plan;
}

export async function guardAmplifiCapability(session: PortalApiSession, capability: AmplifiCapability) {
  const {plan, subscriptionStatus} = await resolveSubscription(session);
  return { ...requireAmplifiCapability(plan.planId, capability), subscriptionStatus };
}
