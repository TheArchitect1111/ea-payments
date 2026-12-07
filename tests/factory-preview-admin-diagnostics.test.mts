import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { NextRequest } from 'next/server';
import { EA_ADMIN_COOKIE, signAdminSession } from '../lib/ea-admin-auth';
import { requireFactoryPreviewAdminScope } from '../lib/factory-preview-admin-scope';

test('Factory Preview admin records safe reason codes and preserves denial responses', async (t) => {
  const secret = 'synthetic-diagnostics-test-secret';
  const warn = t.mock.method(console, 'warn', () => {});
  process.env.VERCEL = '1';
  process.env.VERCEL_ENV = 'preview';
  process.env.EA_FACTORY_PREVIEW_STORAGE = '1';
  process.env.ADMIN_SESSION_SECRET = secret;
  process.env.EA_FACTORY_PREVIEW_TENANT_MAP_JSON = '{"recAlpha":"org_preview_alpha"}';

  const actor = { email: 'admin@example.invalid', name: 'Test Admin', role: 'admin' };
  const valid = signAdminSession(actor);
  const expiredPayload = Buffer.from(JSON.stringify({ ...actor, exp: 0 })).toString('base64url');
  const expired = expiredPayload + '.' + createHmac('sha256', secret).update(expiredPayload).digest('hex');
  const cases = [
    { reason: 'admin_cookie_missing', status: 401 },
    { reason: 'admin_cookie_invalid_signature', status: 401, token: valid + '0' },
    { reason: 'admin_cookie_expired', status: 401, token: expired },
    { reason: 'request_session_rejected', status: 401, token: valid, realm: 'portal' },
    { reason: 'tenant_authorization_denied', status: 403, token: valid, tenant: 'recMissing' },
  ];
  function request(entry: typeof cases[number]) {
    const headers = new Headers();
    if (entry.token) headers.set('cookie', EA_ADMIN_COOKIE + '=' + entry.token +
      (entry.tenant ? '; __Host-ea_factory_preview_tenant=' + entry.tenant : ''));
    if (entry.realm) headers.set('x-ea-realm', entry.realm);
    return new NextRequest('https://preview.example.invalid/api/admin/factory/synthetic-projects', { headers });
  }

  for (const entry of cases) {
    const outcome = await requireFactoryPreviewAdminScope(request(entry));
    assert.equal(outcome.ok, false);
    if (!outcome.ok) {
      assert.equal(outcome.status, entry.status);
      if (entry.status === 401) assert.equal(outcome.error, 'Admin authentication required.');
    }
  }
  const args = warn.mock.calls.map((call) => call.arguments);
  assert.deepEqual(args, cases.map(({ reason, status }) => ['[factory-preview-admin]', { reason, status }]));

  process.env.VERCEL_ENV = 'production';
  assert.deepEqual(await requireFactoryPreviewAdminScope(request(cases[0])), {
    ok: false, status: 404, error: 'Factory Preview admin scope is unavailable.',
  });
  assert.equal(warn.mock.callCount(), cases.length);
});
