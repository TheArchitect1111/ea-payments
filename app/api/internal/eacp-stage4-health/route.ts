import { createHash, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { readDurableProductionEACPStore } from '@/lib/eacp-store';
import { livePrincipalEnabled } from '@/lib/ea-principal-live-policy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const response = (body: object, status: number) => NextResponse.json(body, {
  status, headers: {'Cache-Control':'no-store, private'}
});

// Staged diagnostic only. No client records, credentials, identifiers, or writes.
// This does not authenticate an admin, approve a launch, or enable delivery.
export async function GET(req: NextRequest) {
  const expected = process.env.EACP_STAGE4_PROBE_SHA256;
  const deployedHost = process.env.VERCEL_URL;
  const host = req.headers.get('host');
  if (process.env.VERCEL !== '1' || process.env.VERCEL_ENV !== 'production' ||
      process.env.EACP_PRODUCTION_STORAGE !== 'postgres' ||
      !expected || !/^[a-f0-9]{64}$/.test(expected) || !deployedHost || host !== deployedHost) {
    return response({error:'Unavailable'},404);
  }
  const token = req.headers.get('x-eacp-stage4-probe');
  if (!token || !/^[a-f0-9]{64}$/.test(token) ||
      !timingSafeEqual(Buffer.from(expected,'hex'),createHash('sha256').update(token).digest())) {
    return response({error:'Unavailable'},404);
  }
  try {
    await readDurableProductionEACPStore();
    return response({storage:'ready', principalEnabled:livePrincipalEnabled()},200);
  } catch {
    return response({storage:'unavailable'},503);
  }
}
