import { NextRequest, NextResponse } from 'next/server';
import { getLegalAuditHistory } from '@/lib/trust-engine/audit';
import { requirePortalSessionFromRequest } from '@/lib/auth/resolve-portal-session';

export const dynamic = 'force-dynamic';

/** Customer audit access is scoped to server-resolved identity. Admin access uses the admin legal API. */
export async function GET(req: NextRequest) {
  const session = await requirePortalSessionFromRequest(req, { realm: 'portal' })
    ?? await requirePortalSessionFromRequest(req, { realm: 'simplifi' });
  if (!session?.slug || !session.orgId || !session.sub) {
    return NextResponse.json({ ok: false, error: 'Authentication required' }, { status: 401 });
  }
  const clientId = `portal_${session.slug}`;
  const query = req.nextUrl.searchParams;
  if ((query.has('clientId') && query.get('clientId') !== clientId)
    || (query.has('organizationId') && query.get('organizationId') !== session.orgId)
    || (query.has('userId') && query.get('userId') !== session.sub)) {
    return NextResponse.json({ ok: false, error: 'Not found' }, { status: 404 });
  }
  const requested = Number(query.get('limit') || 50);
  const limit = Number.isFinite(requested) ? Math.max(1, Math.min(100, Math.floor(requested))) : 50;
  const events = await getLegalAuditHistory({ organizationId: session.orgId, clientId, userId: session.sub, limit });
  return NextResponse.json({ ok: true, events: events.filter(event => event.organizationId === session.orgId && event.userId === session.sub && event.metadata?.clientId === clientId) }, { headers: { 'Cache-Control': 'no-store' } });
}
