import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes } from 'node:crypto';
import { hashPassword } from '../lib/ea-password-hash';
import {
  completeFactoryPreviewChallenge,
  createFactoryPreviewChallenge,
  factoryPreviewIdentityReady,
  factoryPreviewPasswordAccepted,
  FACTORY_PREVIEW_SESSION_COOKIE,
  resolveFactoryPreviewPrincipal,
} from '../lib/factory-preview-identity';

test('Preview sign-in requires both factors and keeps tenant and realm boundaries', () => {
  const alpha = 'alpha@example.test';
  const beta = 'beta@example.test';
  const password = randomBytes(32).toString('hex');
  const env = {
    VERCEL: '1',
    VERCEL_ENV: 'preview',
    EA_FACTORY_PREVIEW_STORAGE: '1',
    EA_FACTORY_PREVIEW_IDENTITY_SECRET: randomBytes(48).toString('base64url'),
    EA_FACTORY_PREVIEW_TENANT_MAP_JSON: JSON.stringify({
      recEaFactoryPreviewAlpha: 'org_preview_ea-factory-alpha',
      recEaFactoryPreviewBeta: 'org_preview_ea-factory-beta',
    }),
    EA_FACTORY_PREVIEW_IDENTITIES: JSON.stringify({
      alpha: { email: alpha, passwordHash: hashPassword(password) },
      beta: { email: beta, passwordHash: hashPassword(randomBytes(32).toString('hex')) },
    }),
    RESEND_API_KEY: 'configured-for-test',
    RESEND_FROM_EMAIL: 'mail@example.test',
    EA_AUTH_2FA_DISABLED: '0',
  };
  const original = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  try {
    Object.assign(process.env, env);
    assert.equal(factoryPreviewIdentityReady(), true);
    assert.equal(factoryPreviewPasswordAccepted(alpha, password), true);
    assert.equal(factoryPreviewPasswordAccepted(beta, password), false);
    const request = (value: string) => ({
      cookies: { get: (name: string) => name === FACTORY_PREVIEW_SESSION_COOKIE ? { value } : undefined },
    });
    const { token, code } = createFactoryPreviewChallenge(alpha, 'admin');
    assert.equal(resolveFactoryPreviewPrincipal(request(token)), null);
    assert.equal(completeFactoryPreviewChallenge(token, `wrong${code}`), null);
    assert.equal(completeFactoryPreviewChallenge(token, code, 'client'), null);
    const session = completeFactoryPreviewChallenge(token, code);
    assert.ok(session);
    assert.equal(resolveFactoryPreviewPrincipal(request(session), 'ea-factory-preview-alpha', 'admin')?.actor.role, 'admin');
    assert.equal(resolveFactoryPreviewPrincipal(request(session), 'ea-factory-preview-beta', 'admin'), null);
    assert.equal(resolveFactoryPreviewPrincipal(request(session), undefined, 'client'), null);

    const clientChallenge = createFactoryPreviewChallenge(beta, 'client');
    const client = completeFactoryPreviewChallenge(clientChallenge.token, clientChallenge.code);
    assert.ok(client);
    assert.equal(resolveFactoryPreviewPrincipal(request(client), 'ea-factory-preview-beta', 'client')?.actor.role, 'viewer');
    assert.equal(resolveFactoryPreviewPrincipal(request(client), undefined, 'admin'), null);

    process.env.EA_FACTORY_PREVIEW_TENANT_MAP_JSON = JSON.stringify({ recEaFactoryPreviewAlpha: 'org_preview_ea-factory-beta' });
    assert.equal(factoryPreviewIdentityReady(), false);
    assert.equal(resolveFactoryPreviewPrincipal(request(session)), null);
    process.env.VERCEL_ENV = 'production';
    assert.equal(factoryPreviewIdentityReady(), false);
    assert.equal(resolveFactoryPreviewPrincipal(request(client)), null);
  } finally {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
