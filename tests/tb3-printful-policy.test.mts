import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TB3_ORGANIZATION_ID } from '../lib/tb3/contracts';
import {
  fulfillmentProviderForTenant,
  requireFulfillmentProvider,
  resolveTenantFulfillment,
  TB3_PRINTFUL_STORE_ID,
} from '../lib/tb3/printful-policy';
import { PrintfulError, requestTb3Printful } from '../lib/tb3/printful-transport';

const OTHER_ORGANIZATION_ID = 'org-other-tenant';

test('TB3 is exclusively assigned to Printful', () => {
  assert.equal(fulfillmentProviderForTenant(TB3_ORGANIZATION_ID), 'printful');
});

test('every other tenant keeps Bonfire fulfillment', () => {
  assert.equal(fulfillmentProviderForTenant(OTHER_ORGANIZATION_ID), 'bonfire');
});

test('TB3 fails closed without a Printful credential', () => {
  assert.throws(
    () => resolveTenantFulfillment(TB3_ORGANIZATION_ID, {}),
    (error: unknown) => error instanceof PrintfulError && error.status === 503,
  );
});

test('TB3 resolves the pinned Printful store when configured', () => {
  assert.deepEqual(resolveTenantFulfillment(TB3_ORGANIZATION_ID, { PRINTFUL_API_KEY: 'synthetic-key' }), {
    provider: 'printful',
    storeId: TB3_PRINTFUL_STORE_ID,
  });
});

test('non-TB3 tenants resolve Bonfire without a Printful credential', () => {
  assert.deepEqual(resolveTenantFulfillment(OTHER_ORGANIZATION_ID, {}), { provider: 'bonfire' });
});

test('provider exclusivity is enforced in both directions', () => {
  assert.equal(requireFulfillmentProvider(TB3_ORGANIZATION_ID, 'printful'), 'printful');
  assert.equal(requireFulfillmentProvider(OTHER_ORGANIZATION_ID, 'bonfire'), 'bonfire');
  assert.throws(() => requireFulfillmentProvider(TB3_ORGANIZATION_ID, 'bonfire'), PrintfulError);
  assert.throws(() => requireFulfillmentProvider(OTHER_ORGANIZATION_ID, 'printful'), PrintfulError);
});

test('transport sends the exact authenticated Printful request and returns result', async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify({ code: 200, result: { id: 42 } }), { status: 200 });
  }) as typeof fetch;
  const result = await requestTb3Printful<{ id: number }>('/store/products', { method: 'GET' }, {
    apiKey: 'synthetic-key',
    storeId: TB3_PRINTFUL_STORE_ID,
    fetcher,
  });
  assert.deepEqual(result, { id: 42 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.printful.com/store/products');
  const headers = new Headers(calls[0].init.headers);
  assert.equal(headers.get('authorization'), 'Bearer synthetic-key');
  assert.equal(headers.get('x-pf-store-id'), String(TB3_PRINTFUL_STORE_ID));
  assert.equal(headers.get('content-type'), 'application/json');
});

test('transport rejects invalid paths without a network call', async () => {
  let called = false;
  const fetcher = (async () => {
    called = true;
    return new Response('{}');
  }) as typeof fetch;
  await assert.rejects(
    requestTb3Printful('/https://evil.example', {}, { apiKey: 'synthetic-key', storeId: 1, fetcher }),
    (error: unknown) => error instanceof PrintfulError && error.status === 400,
  );
  assert.equal(called, false);
});

test('transport fails closed without a credential', async () => {
  await assert.rejects(
    requestTb3Printful('/store/products', {}, { apiKey: '  ', storeId: 1, fetcher: fetch }),
    (error: unknown) => error instanceof PrintfulError && error.status === 503,
  );
});

test('transport rejects unconfirmed provider responses', async () => {
  const fetcher = (async () =>
    new Response(JSON.stringify({ code: 200 }), { status: 200 })) as typeof fetch;
  await assert.rejects(
    requestTb3Printful('/store/products', {}, { apiKey: 'synthetic-key', storeId: 1, fetcher }),
    (error: unknown) => error instanceof PrintfulError && error.status === 502,
  );
});
