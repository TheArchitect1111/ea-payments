import { NextRequest, NextResponse } from 'next/server';
import { sendAuthEmail } from '@/lib/ea-auth-email';
import {
  completeFactoryPreviewChallenge,
  createFactoryPreviewChallenge,
  FACTORY_PREVIEW_MFA_COOKIE,
  factoryPreviewIdentityCookie,
  factoryPreviewIdentityReady,
  factoryPreviewIdentityChecks,
  factoryPreviewPasswordAccepted,
  resolveFactoryPreviewPrincipal,
} from '@/lib/factory-preview-identity';
import { isFactoryPreviewStorageEnabled, isFactorySyntheticSameOrigin } from '@/lib/factory-synthetic-project-access.mjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const headers = { 'Cache-Control': 'no-store' };
function respond(body: object, status = 200) {
  return NextResponse.json(body, { status, headers });
}

export function GET(request: NextRequest) {
  if (!isFactoryPreviewStorageEnabled()) return respond({ error: 'Not found.' }, 404);
  const principal = resolveFactoryPreviewPrincipal(request, undefined, 'client');
  if (!principal) return respond({ error: 'Preview sign-in required.' }, 401);
  const { organizationId, portalSlug, realm } = principal;
  return respond({ organizationId, portalSlug, realm });
}

export async function POST(request: NextRequest) {
  if (!isFactoryPreviewStorageEnabled()) return respond({ error: 'Not found.' }, 404);
  if (!isFactorySyntheticSameOrigin(request)) return respond({ error: 'Same-origin request required.' }, 403);
  const body = await request.json().catch(() => null);

  if (body?.action === 'start') {
    if (body.realm !== 'client') {
      return respond({ error: 'Factory Preview administrators must use EA Master Portal sign-in.' }, 403);
    }
    if (!factoryPreviewIdentityReady()) {
      const failed = Object.entries(factoryPreviewIdentityChecks()).filter(([,ok]) => !ok).map(([name]) => name);
      console.warn('[factory-preview-auth] Configuration checks failed:', failed.join(', '));
      return respond({ error: 'Preview sign-in is not configured.' }, 503);
    }
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!factoryPreviewPasswordAccepted(email, password)) {
      return respond({ error: 'Invalid Preview sign-in.' }, 401);
    }
    const { token, code } = createFactoryPreviewChallenge(email, 'client');
    const sent = await sendAuthEmail({
      to: email,
      subject: 'EA Factory Preview verification code',
      title: 'Complete Preview sign-in',
      bodyHtml: `<p>Your verification code is <strong>${code}</strong>. It expires in 10 minutes.</p>`,
      text: `Your EA Factory Preview verification code is ${code}. It expires in 10 minutes.`,
    });
    if (!sent.ok) return respond({ error: 'Could not send the verification code.' }, 503);
    const response = respond({ requiresMfa: true });
    response.cookies.set(factoryPreviewIdentityCookie('mfa', token));
    return response;
  }

  if (body?.action === 'verify') {
    if (!factoryPreviewIdentityReady()) {
      const failed = Object.entries(factoryPreviewIdentityChecks()).filter(([,ok]) => !ok).map(([name]) => name);
      console.warn('[factory-preview-auth] Configuration checks failed:', failed.join(', '));
      return respond({ error: 'Preview sign-in is not configured.' }, 503);
    }
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const challenge = request.cookies.get(FACTORY_PREVIEW_MFA_COOKIE)?.value;
    const session = /^[A-Za-z0-9_-]{16}$/.test(code) && completeFactoryPreviewChallenge(challenge, code, 'client');
    if (!session) return respond({ error: 'Invalid or expired verification code.' }, 401);
    const response = respond({ ok: true });
    response.cookies.set(factoryPreviewIdentityCookie('session', session));
    response.cookies.set(factoryPreviewIdentityCookie('mfa', '', true));
    return response;
  }

  return respond({ error: 'Unknown sign-in action.' }, 400);
}
