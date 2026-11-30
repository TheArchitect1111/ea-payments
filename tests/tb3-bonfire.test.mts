/**
 * Historical TB3 Bonfire-positive tests are retired with the Printful-exclusive
 * TB3 policy. Preserve other tenant Bonfire integrations in their own tests.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read = (p:string) => readFileSync(p,'utf8');

test('TB3 Bonfire seller CSV route is permanently fail-closed', () => {
  const route=read('app/api/bricks/bonfire-csv-import/route.ts');
  assert.match(route,/status:\s*410/,'POST must refuse legacy Bonfire seller imports');
  assert.doesNotMatch(route,/importBonfireCsv|ingestVerifiedBonfireOrder|writeBrickRecord|trackTb3MerchSale/,'Retired route must never persist a Bonfire payment');
});

test('TB3 portal does not offer Bonfire imports, reports or checkout', () => {
  const panel=read('app/portal/components/Tb3MerchSales.tsx');
  assert.match(panel,/Printful/);
  assert.match(panel,/not open yet/);
  assert.doesNotMatch(panel,/\/api\/bricks\/bonfire-csv-import|\/api\/tb3\/bonfire|Import sales|Bonfire seller/i);
});

test('TB3 legacy Bonfire webhooks/sales APIs are not routable', () => {
  for(const pathname of ['app/api/tb3/bonfire/webhook/route.ts','app/api/tb3/bonfire/sales/route.ts']) {
    assert.equal(existsSync(pathname),false,pathname+' must be retired for TB3');
  }
});

test('Other EA tenant providers are not removed by TB3 policy', () => {
  assert.equal(existsSync('lib/bricks/commerce-family.ts'),true);
});
