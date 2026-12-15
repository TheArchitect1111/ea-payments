import 'server-only';
import type { NextRequest } from 'next/server';
import { guardBrick } from '@/lib/bricks/access';
import { findMembership } from '@/lib/memberships';
import { loadTenantInstall } from '@/lib/modules/tenant-install';
import { pilotEnabled } from './pilot.mjs';
import { createMasteryStore } from './store.mjs';

export async function authorizeMastery(req: NextRequest, slug: string) {
  if (process.env.VERCEL_ENV !== 'preview' || process.env.EA_MASTERY_ENABLED !== '1')
    return { ok: false as const, response: Response.json({ error: 'Not available.' }, { status: 404 }) };
  const guard = await guardBrick(req, slug, 'training', 'viewer');
  if (!guard.ok) return guard;
  const { tenant, session } = guard;
  if (!pilotEnabled(process.env, slug, tenant.organizationId) || !session.email)
    return { ok: false as const, response: Response.json({ error: 'Not available.' }, { status: 404 }) };
  const membership = await findMembership(session.email, tenant.organizationId);
  const install = await loadTenantInstall(tenant.organizationId);
  if (!membership || membership.status !== 'active' || membership.organizationId !== tenant.organizationId ||
    membership.userEmail !== session.email.trim().toLowerCase() || !/^rec[a-zA-Z0-9]+$/.test(membership.id) ||
    !install || install.portalSlug !== slug || install.state !== 'installed' || !install.admitted.includes('training'))
    return { ok: false as const, response: Response.json({ error: 'Training access denied.' }, { status: 403 }) };
  return { ok: true as const, scope: { ...tenant, learnerId: membership.id } };
}

export function masteryStore() {
  const projectRef = process.env.EA_MASTERY_PREVIEW_SUPABASE_REF ?? '';
  const key = process.env.EA_MASTERY_PREVIEW_SUPABASE_SERVICE_ROLE_KEY ?? '';
  // Require a dedicated preview legacy service-role token, not a public or shared application key.
  const parts = key.split('.');
  if (parts.length !== 3) throw Error('Dedicated mastery storage is not configured');
  const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {role?: string; ref?: string};
  if (claims.role !== 'service_role' || claims.ref !== projectRef)
    throw Error('Mastery database credential scope mismatch');
  return createMasteryStore({ projectRef, key });
}
