import crypto from 'node:crypto';

export const EA_ADMIN_COOKIE = 'ea_admin_session';
export const EA_ADMIN_SESSION_DAYS = 30;
const TTL_MS = EA_ADMIN_SESSION_DAYS * 24 * 60 * 60 * 1000;
const TTL_SECONDS = EA_ADMIN_SESSION_DAYS * 24 * 60 * 60;

export type AdminSessionUser = {
  email: string;
  name: string;
  role: string;
  orgId?: string;
};

function secret(): string {
  return process.env.ADMIN_SESSION_SECRET ?? '';
}

function signPayload(encoded: string): string {
  const sec = secret();
  if (!sec) return '';
  return crypto.createHmac('sha256', sec).update(encoded).digest('hex');
}

export function signAdminSession(user?: AdminSessionUser): string {
  const sec = secret();
  if (!sec) throw new Error('ADMIN_SESSION_SECRET not configured.');

  const payload = user
    ? {
        email: user.email,
        name: user.name,
        role: user.role,
        orgId: user.orgId,
        mfa: true,
        exp: Date.now() + TTL_MS,
      }
    : { exp: Date.now() + TTL_MS };

  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = signPayload(encoded);
  if (!sig) throw new Error('ADMIN_SESSION_SECRET not configured.');
  return `${encoded}.${sig}`;
}

export function inspectAdminSession(token: string | undefined):
  | { ok: true; user: AdminSessionUser }
  | { ok: false; reason: 'missing' | 'signing_unavailable' | 'invalid_signature' | 'invalid_payload' | 'expired' } {
  if (!token) return { ok: false, reason: 'missing' };
  const sec = secret();
  if (!sec) return { ok: false, reason: 'signing_unavailable' };

  const dotIdx = token.lastIndexOf('.');
  if (dotIdx === -1) return { ok: false, reason: 'invalid_signature' };

  const encoded = token.slice(0, dotIdx);
  const provided = token.slice(dotIdx + 1);

  try {
    const expectedSig = signPayload(encoded);
    if (!expectedSig || provided.length !== expectedSig.length || !/^[a-f0-9]+$/.test(provided) ||
        !crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expectedSig))) {
      return { ok: false, reason: 'invalid_signature' };
    }
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      email?: string;
      name?: string;
      role?: string;
      orgId?: string;
      exp?: number;
    };
    if (typeof payload.exp !== 'number') return { ok: false, reason: 'invalid_payload' };
    if (payload.exp < Date.now()) return { ok: false, reason: 'expired' };
    if (typeof payload.email !== 'string' || !payload.email.trim() ||
        typeof payload.role !== 'string' || !['owner', 'admin', 'administrator', 'manager', 'staff', 'viewer', 'guest', 'marketing-reviewer'].includes(payload.role.toLowerCase())) return { ok: false, reason: 'invalid_payload' };
    return { ok: true, user: {
      email: payload.email,
      name: payload.name || payload.email,
      role: payload.role,
      orgId: payload.orgId,
    } };
  } catch {
    return { ok: false, reason: 'invalid_payload' };
  }
}

export function parseAdminSession(token: string | undefined): AdminSessionUser | null {
  const result = inspectAdminSession(token);
  return result.ok ? result.user : null;
}

export function verifyAdminSession(token: string | undefined): boolean {
  return parseAdminSession(token) !== null;
}

export function makeAdminSessionCookie(token: string) {
  return {
    name: EA_ADMIN_COOKIE,
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: TTL_SECONDS,
  };
}
