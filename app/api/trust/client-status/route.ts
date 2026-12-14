import { NextRequest, NextResponse } from 'next/server';
import { getClientLegalStatus } from '@/lib/trust-engine/api';
import { getClientLegalProfile } from '@/lib/trust-engine/client-store';
import { requirePortalSessionFromRequest } from '@/lib/auth/resolve-portal-session';
import type { TrustProductId } from '@/lib/trust-engine/types';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const session = await requirePortalSessionFromRequest(req, { realm: 'portal' })
    ?? await requirePortalSessionFromRequest(req, { realm: 'simplifi' });
  if (!session?.slug || !session.orgId || !session.sub) {
    return NextResponse.json({ ok: false, error: 'Authentication required' }, { status: 401 });
  }
  const clientId = `portal_${session.slug}`;
  const query = req.nextUrl.searchParams;
  if (query.has('clientId') && query.get('clientId') !== clientId) {
    return NextResponse.json({ ok: false, error: 'Not found' }, { status: 404 });
  }
  const profile = await getClientLegalProfile(clientId);
  if (profile && (profile.organizationId !== session.orgId || profile.userId !== session.sub)) {
    return NextResponse.json({ ok: false, error: 'Not found' }, { status: 404 });
  }
  const productId: TrustProductId = profile?.productId ?? (session.realm === 'simplifi' ? 'simplifi' : 'portal_products');
  if (query.has('productId') && query.get('productId') !== productId) {
    return NextResponse.json({ ok: false, error: 'Not found' }, { status: 404 });
  }
  const status = await getClientLegalStatus({ productId, profile });
  return NextResponse.json({ ok: true, status }, { headers: { 'Cache-Control': 'no-store' } });
}
