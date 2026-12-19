import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/20261202153000_eacp_preview_store.sql', import.meta.url), 'utf8').toLowerCase();

test('EACP migration is additive and uses the private Preview schema only', () => {
  assert.match(migration, /create table ea_factory_preview\.eacp_store/);
  assert.match(migration, /organization_id text primary key/);
  assert.match(migration, /alter table ea_factory_preview\.eacp_store force row level security/);
  assert.doesNotMatch(migration, /(?:create|alter|drop)\s+(?:table|schema)\s+(?:public|ayf_[a-z0-9_]+)\./);
  assert.doesNotMatch(migration, /(?:grant|revoke)\s+[^;]+\s+on\s+(?:schema|all tables in schema)\s+ayf_/);
});

test('EACP RLS binds access to signed tenant and active actor membership with restricted writes', () => {
  assert.match(migration, /factory_preview_eacp_read[\s\S]*?context_is_valid\(\)[\s\S]*?organization_id = nullif\(current_setting\('ea_factory_preview\.organization_id'/);
  assert.match(migration, /m\.actor_email = nullif\(current_setting\('ea_factory_preview\.actor_email'/);
  assert.match(migration, /m\.status = 'active' and m\.role in \('staff', 'manager', 'admin', 'owner'\)/);
  assert.match(migration, /new\.version <> old\.version \+ 1/);
  assert.match(migration, /grant select, insert, update on ea_factory_preview\.eacp_store to ea_factory_preview_app/);
  assert.doesNotMatch(migration, /grant\s+[^;]*delete[^;]*on ea_factory_preview\.eacp_store/i);
});

test('EACP migration stays transactional and refuses writes without signed organization context', () => {
  assert.match(migration, /^(?:\s*--[^\n]*\n)*\s*begin;/);
  assert.match(migration, /not ea_factory_preview\.context_is_valid\(\) or v_org is distinct from new\.organization_id/);
  assert.match(migration, /new\.version <> 1/);
  assert.match(migration, /commit;\s*$/);
});
