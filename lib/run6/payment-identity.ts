import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { factoryPreviewPasswordAccepted, run6ConfiguredIdentity } from '@/lib/factory-preview-identity';
import { challengeStore } from './payment-challenges';
import { authorize, hash, orgFor, preview } from './scope.mjs';

export const PAYMENT_MFA_COOKIE = '__Host-ea_run6_payment_mfa';
export const PAYMENT_SESSION_COOKIE = '__Host-ea_run6_payment_session';
export const PAYMENT_IDENTITY_MODE = 'run6-payment-mfa-v1';
const branch = 'ea/dual-launch-integration-20261215';
type Ticket = { role: Role; email: string; release: string; nonce: string; exp: number };
type Role = 'writer' | 'reader';
type RequestCookies = { cookies: { get(name: string): { value: string } | undefined } };

export function paymentRelease() {
  try {
    const release = preview();
    if (release.branch !== branch || process.env.VERCEL !== '1' ||
        process.env.EA_FACTORY_PREVIEW_STORAGE !== '1' ||
        process.env.EA_AUTH_2FA_DISABLED === '1' ||
        (process.env.EA_FACTORY_PREVIEW_IDENTITY_SECRET ?? '').length < 43) return null;
    return release;
  } catch { return null; }
}

function mac(purpose: string, input: string) {
  return createHmac('sha256', process.env.EA_FACTORY_PREVIEW_IDENTITY_SECRET!)
    .update('ea-run6-payment-v1:' + purpose + ':' + input).digest('base64url');
}
function equal(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
function sign(kind: 'mfa' | 'session', ticket: Ticket) {
  const data = Buffer.from(JSON.stringify(ticket)).toString('base64url');
  return data + '.' + mac(kind, data);
}
function read(kind: 'mfa' | 'session', value?: string): Ticket | null {
  const release = paymentRelease();
  if (!release || !value || value.length > 4096) return null;
  const [data, sig, extra] = value.split('.');
  if (!data || !sig || extra !== undefined || !equal(mac(kind, data), sig)) return null;
  try {
    const t = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as Ticket;
    if (!['writer','reader'].includes(t.role) || typeof t.email !== 'string' || typeof t.nonce !== 'string' ||
        !Number.isSafeInteger(t.exp) || t.exp <= Date.now() ||
        t.release !== hash(release) || !run6ConfiguredIdentity(t.email)) return null;
    return t;
  } catch { return null; }
}
function code(t: Ticket) { return mac('code', JSON.stringify(t)).slice(0,16); }

export async function startPaymentIdentity(email: string, password: string, role: Role) {
  const release = paymentRelease();
  const normalized = email.trim().toLowerCase();
  if (!['writer','reader'].includes(role) || !release || !run6ConfiguredIdentity(normalized) ||
      !factoryPreviewPasswordAccepted(normalized, password)) return null;
  const t: Ticket = { role, email: normalized, release: hash(release),
    nonce: randomBytes(32).toString('base64url'), exp: Date.now() + 600_000 };
  if (!await challengeStore.issue(t)) return null;
  return { challenge: sign('mfa', t), code: code(t), email: normalized };
}
export async function finishPaymentIdentity(challenge: string | undefined, entered: string) {
  const t = read('mfa', challenge);
  if (!t) return null;
  const correct = /^[A-Za-z0-9_-]{16}$/.test(entered) && equal(entered, code(t));
  if (!await challengeStore.attempt(t, correct) || !correct) return null;
  return sign('session', { ...t, exp: Date.now() + 3_600_000 });
}
export function paymentIdentityCookie(kind: 'mfa' | 'session', value: string, clear = false) {
  return { name: kind === 'mfa' ? PAYMENT_MFA_COOKIE : PAYMENT_SESSION_COOKIE,
    value, httpOnly: true, secure: true, sameSite: 'strict' as const, path: '/',
    maxAge: clear ? 0 : kind === 'mfa' ? 600 : 3600 };
}
export function readPaymentIdentity(request: RequestCookies) {
  const t = read('session', request.cookies.get(PAYMENT_SESSION_COOKIE)?.value);
  if (!t) return null;
  const identity = run6ConfiguredIdentity(t.email);
  if (!identity) return null;
  const tenant = identity.organizationId === orgFor('alpha') ? 'alpha' :
    identity.organizationId === orgFor('beta') ? 'beta' : null;
  if (!tenant || identity.portalSlug !== 'ea-factory-preview-' + tenant) return null;
  return { ...identity, tenant, role: t.role, sessionHash: hash(t.nonce), subjectHash: hash(identity.email) };
}

/** The alternate admission path is a separate, reviewer-signed test capability,
 * never a portal-owner grant. Verify the signature here as well as at dispatch.
 */
export function authorizePaymentIdentity(request: RequestCookies, envelope: unknown, slug: string, body: unknown) {
  try {
    const release = paymentRelease();
    if (!release) return null;
    const scope = authorize(envelope, 'payment', release);
    const identity = readPaymentIdentity(request);
    const sessions = scope.sessions;
    if (!identity || !sessions || !['writer','reader','foreign'].every(k =>
      typeof sessions[k] === 'string' && /^[a-f0-9]{64}$/.test(sessions[k])) ||
      new Set([sessions.writer,sessions.reader,sessions.foreign]).size !== 3 ||
      identity.sessionHash !== sessions[identity.role] ||
      scope.readerRole !== 'sandbox-payment-reader' ||
      (identity.role === 'reader' && (!body || typeof body !== 'object' || !('action' in body) ||
       !['status','access','delivery'].some(action => action === body.action))) ||
        scope.identityMode !== PAYMENT_IDENTITY_MODE ||
        scope.identityRole !== 'sandbox-payment-operator' ||
        scope.tenant !== identity.tenant || slug !== identity.portalSlug ||
        scope.subjectHash !== identity.subjectHash ||
        scope.checkout !== 'approved-test-only' || scope.privateDispatch !== true ||
        scope.refund !== true || !Array.isArray(scope.requests) ||
        !scope.requests.includes(hash(body))) return null;
    return { organizationId: identity.organizationId, clientId: 'portal_' + slug,
      subject: identity.email, email: identity.email };
  } catch { return null; }
}
