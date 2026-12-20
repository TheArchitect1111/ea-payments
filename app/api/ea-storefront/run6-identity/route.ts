import { NextRequest, NextResponse } from 'next/server';
import { sendAuthEmail } from '@/lib/ea-auth-email';
import { isFactorySyntheticSameOrigin } from '@/lib/factory-synthetic-project-access.mjs';
import { PAYMENT_MFA_COOKIE, PAYMENT_IDENTITY_MODE, paymentRelease, readPaymentIdentity,
  startPaymentIdentity, finishPaymentIdentity, paymentIdentityCookie } from '@/lib/run6/payment-identity';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

export function GET(req: NextRequest) {
  if (!paymentRelease()) return reply({ error: 'Unavailable' }, 404);
  const identity = readPaymentIdentity(req);
  if (!identity) return reply({ authenticated: false }, 401);
  return reply({ authenticated: true, identityMode: PAYMENT_IDENTITY_MODE,
    role: identity.role, sessionHash: identity.sessionHash, tenant: identity.tenant, portalSlug: identity.portalSlug, subjectHash: identity.subjectHash });
}
export async function POST(req: NextRequest) {
  if (!paymentRelease()) return reply({ error: 'Unavailable' }, 404);
  if (!isFactorySyntheticSameOrigin(req) || req.headers.get('origin') !== paymentRelease()?.origin)
    return reply({ error: 'Unavailable' }, 403);
  const body = await req.json().catch(() => null);
  if (body?.action === 'start') {
    const email = typeof body.email === 'string' ? body.email : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const challenge = await startPaymentIdentity(email, password, body.role).catch(() => null);
    if (!challenge) return reply({ error: 'Invalid synthetic sign-in' }, 401);
    const sent = await sendAuthEmail({ to: challenge.email, subject: 'EA Run 6 sandbox verification',
      title: 'Confirm sandbox test identity',
      bodyHtml: '<p>Your verification code is <strong>' + challenge.code + '</strong>. It expires in 10 minutes.</p>',
      text: 'EA Run 6 verification code: ' + challenge.code });
    if (!sent.ok) return reply({ error: 'Could not send verification code' }, 503);
    const response = reply({ requiresMfa: true });
    response.cookies.set(paymentIdentityCookie('mfa', challenge.challenge));
    response.cookies.set(paymentIdentityCookie('session', '', true));
    return response;
  }
  if (body?.action === 'verify') {
    const entered = typeof body.code === 'string' ? body.code.trim() : '';
    const session = await finishPaymentIdentity(req.cookies.get(PAYMENT_MFA_COOKIE)?.value, entered).catch(() => null);
    if (!session) return reply({ error: 'Invalid or expired verification code' }, 401);
    const response = reply({ ok: true });
    response.cookies.set(paymentIdentityCookie('session', session));
    response.cookies.set(paymentIdentityCookie('mfa', '', true));
    return response;
  }
  return reply({ error: 'Unknown action' }, 400);
}
