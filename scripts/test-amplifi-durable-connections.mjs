import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const [migration, store, callback, list, publish] = await Promise.all([
  read('supabase/migrations/011_amplifi_social_connections.sql'),
  read('lib/amplifi-connection-store.ts'),
  read('app/api/portal/amplifi/native-connections/[provider]/callback/route.ts'),
  read('app/api/portal/amplifi/native-connections/route.ts'),
  read('app/api/portal/amplifi/native-publish/route.ts'),
]);

assert.match(migration, /primary key \(portal_slug, provider\)/);
assert.match(migration, /revoke all .* from anon, authenticated/);
assert.match(store, /encryptAccounts\(accounts\)/);
assert.match(store, /isSupabaseReady\(\)/);
assert.match(store, /AIRTABLE_AMPLIFI_CONNECTIONS_TABLE_ID/);
assert.match(store, /loadFromAirtable\(portalSlug, provider\)/);
assert.match(store, /saveToAirtable\(portalSlug, provider, accounts\)/);
assert.match(callback, /saveAmplifiConnections\(signedState!\.portalSlug/);
assert.match(callback, /subcode=36009/);
assert.match(callback, /loadAmplifiConnections\(signedState!\.portalSlug, value\)/);
assert.match(callback, /instagram-missing/);
assert.match(list, /loadAmplifiConnections\(auth\.session\.slug\)/);
assert.doesNotMatch(list, /req\.cookies|decryptAccounts/);
assert.match(list, /loadAmplifiConnections\(auth\.session\.slug\)/);
assert.match(publish, /publishThroughGateway\(\{ portalSlug:auth\.session\.slug/);
assert.match(publish, /guardAmplifiCapability\(auth\.session, 'publishing'\)/);
const gateway=await read('lib/amplifi-publishing-gateway.ts');
assert.match(gateway, /loadAmplifiConnections\(portalSlug\)/);
assert.match(gateway, /platforms\.includes\(account\.platform\)/);
assert.match(gateway, /Native scheduling is unavailable/);

console.log('Amplifi durable connection contract: PASS');
