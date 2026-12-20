import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { FACTORY_PREVIEW_CERTIFICATION_TENANTS } from '@/lib/factory-preview-certification-tenants';
import { verifyPassword } from '@/lib/ea-password-hash';
import { isFactoryPreviewStorageEnabled, resolveFactoryPreviewOrganizationId } from '@/lib/factory-synthetic-project-access.mjs';

export const FACTORY_PREVIEW_SESSION_COOKIE = '__Host-ea_factory_preview_session';
export const FACTORY_PREVIEW_MFA_COOKIE = '__Host-ea_factory_preview_mfa';
export type FactoryPreviewRealm = 'admin' | 'client';
const MFA_TTL = 600;
const SESSION_TTL = 3600;

function credentials() {
  if (!isFactoryPreviewStorageEnabled()) return [];
  let value: unknown;
  try { value = JSON.parse(process.env.EA_FACTORY_PREVIEW_IDENTITIES ?? ''); }
  catch { return []; }
  if (!value || typeof value !== 'object') return [];

  const records = Object.entries(FACTORY_PREVIEW_CERTIFICATION_TENANTS).map(([key, tenant]) => {
    const record = (value as Record<string, { email?: unknown; passwordHash?: unknown }>)[key];
    const email = typeof record?.email === 'string' ? record.email.trim().toLowerCase() : '';
    const passwordHash = typeof record?.passwordHash === 'string' ? record.passwordHash : '';
    return { ...tenant, email, passwordHash };
  });
  return records.every(({ email, passwordHash }) =>
    /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && /^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(passwordHash),
  ) && records[0].email !== records[1].email ? records : [];
}

function secret() {
  const value = process.env.EA_FACTORY_PREVIEW_IDENTITY_SECRET?.trim();
  return isFactoryPreviewStorageEnabled() && value && value.length >= 43 ? value : null;
}

export function factoryPreviewIdentityChecks() {
  const accounts = credentials();
  return {
    signingSecret: Boolean(secret()),
    emailApiKey: Boolean(process.env.RESEND_API_KEY?.trim()),
    emailSender: Boolean(process.env.RESEND_FROM_EMAIL?.trim()),
    mfaEnabled: process.env.EA_AUTH_2FA_DISABLED !== '1',
    identitiesValid: accounts.length === 2,
    tenantMappingValid: accounts.length === 2 && accounts.every(isMapped),
  };
}
export function factoryPreviewIdentityReady() {
  return Object.values(factoryPreviewIdentityChecks()).every(Boolean);
}

export function factoryPreviewPasswordAccepted(email: string, password: string) {
  const account = credentials().find((entry) => entry.email === email);
  return Boolean(account && password.length <= 512 && verifyPassword(password, account.passwordHash));
}

type Ticket = { email: string; realm: FactoryPreviewRealm; exp: number; nonce: string };
type TokenKind = 'mfa' | 'session';

function equal(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function digest(key: string, purpose: string, value: string) {
  return createHmac('sha256', key).update(`ea-factory-preview:${purpose}:${value}`).digest('base64url');
}

function sign(kind: TokenKind, ticket: Ticket) {
  const key = secret();
  if (!key) throw new Error('Preview identity secret unavailable.');
  const encoded = Buffer.from(JSON.stringify(ticket)).toString('base64url');
  return `${encoded}.${digest(key, kind, encoded)}`;
}

function parse(kind: TokenKind, token?: string): Ticket | null {
  const key = secret();
  if (!key || !token || token.length > 2048) return null;
  const [encoded, signature, extra] = token.split('.');
  if (!signature || extra !== undefined || !equal(signature, digest(key, kind, encoded))) return null;
  try {
    const ticket = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Ticket;
    if (typeof ticket.email !== 'string' || (ticket.realm !== 'admin' && ticket.realm !== 'client') ||
      typeof ticket.nonce !== 'string' || !Number.isSafeInteger(ticket.exp) || ticket.exp <= Date.now()) return null;
    return ticket;
  } catch { return null; }
}

function mfaCode(ticket: Ticket, key: string) {
  return digest(key, 'code', JSON.stringify(ticket)).slice(0, 16);
}

export function createFactoryPreviewChallenge(email: string, realm: FactoryPreviewRealm) {
  const key = secret();
  if (!key) throw new Error('Preview identity secret unavailable.');
  const ticket = { email, realm, exp: Date.now() + MFA_TTL * 1000, nonce: randomBytes(32).toString('base64url') };
  return { token: sign('mfa', ticket), code: mfaCode(ticket, key) };
}

export function completeFactoryPreviewChallenge(
  token: string | undefined,
  code: string,
  expectedRealm?: FactoryPreviewRealm,
) {
  const key = secret();
  const ticket = parse('mfa', token);
  if (!key || !ticket || (expectedRealm && ticket.realm !== expectedRealm) ||
      !credentials().some((account) => account.email === ticket.email) ||
      !equal(code, mfaCode(ticket, key))) return null;
  return sign('session', { ...ticket, exp: Date.now() + SESSION_TTL * 1000 });
}

export function factoryPreviewIdentityCookie(kind: TokenKind, value: string, clear = false) {
  return {
    name: kind === 'mfa' ? FACTORY_PREVIEW_MFA_COOKIE : FACTORY_PREVIEW_SESSION_COOKIE,
    value,
    httpOnly: true,
    secure: true,
    sameSite: 'strict' as const,
    path: '/',
    maxAge: clear ? 0 : kind === 'mfa' ? MFA_TTL : SESSION_TTL,
  };
}

function isMapped(account: { organizationId: string; previewOrganizationId: string }) {
  try { return resolveFactoryPreviewOrganizationId(account.organizationId) === account.previewOrganizationId; }
  catch { return false; }
}

export function resolveFactoryPreviewPrincipal(
  request: { cookies: { get(name: string): { value: string } | undefined } },
  slug?: string,
  realm?: FactoryPreviewRealm,
) {
  const ticket = parse('session', request.cookies.get(FACTORY_PREVIEW_SESSION_COOKIE)?.value);
  if (!ticket || (realm && ticket.realm !== realm)) return null;
  const account = credentials().find((entry) => entry.email === ticket.email);
  if (!account || (slug && account.portalSlug !== slug) || !isMapped(account)) return null;
  const role = ticket.realm === 'admin' ? 'admin' as const : 'viewer' as const;
  const { organizationId, previewOrganizationId, portalSlug, email } = account;
  return {
    realm: ticket.realm,
    organizationId,
    previewOrganizationId,
    portalSlug,
    actor: { email, role },
    membership: { organizationId, userEmail: email, role, status: 'active' as const },
  };
}


/** Identity lookup only: no role or session is issued by this function.
 * The separate Run 6 payment realm verifies password, MFA and signed scope.
 */
export function run6ConfiguredIdentity(email: string) {
  if (process.env.VERCEL_GIT_COMMIT_REF !== 'ea/dual-launch-integration-20261215' ||
      !factoryPreviewIdentityReady()) return null;
  const account = credentials().find(entry => entry.email === email.trim().toLowerCase());
  if (!account || !isMapped(account)) return null;
  return { email: account.email, organizationId: account.organizationId, portalSlug: account.portalSlug };
}
