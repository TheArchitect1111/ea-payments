import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const stripBom = (value) => (value.charCodeAt(0) === 0xfeff ? value.slice(1) : value);
const read = (relative) => stripBom(readFileSync(path.join(root, relative), 'utf8'));
const lower = (relative) => read(relative).toLowerCase();

const migrationsDir = path.join(root, 'supabase', 'migrations');
const basePreviewMigration = readdirSync(migrationsDir).find((name) => name.endsWith('_ea_factory_preview.sql'));
assert.ok(basePreviewMigration, 'base EA Factory Preview migration exists');

const base = lower(path.join('supabase', 'migrations', basePreviewMigration));
const claims = lower('supabase/migrations/016_factory_project_claims.sql');
const previewClaims = lower('supabase/preview/017_factory_preview_project_claims.sql');

test('hosted claim migration owns a private table and only service_role can claim', () => {
  assert.match(claims, /create table public\.ea_factory_project_claims/);
  assert.match(claims, /enable row level security/);
  assert.match(claims, /revoke all on public\.ea_factory_project_claims from public, anon, authenticated, service_role/);
  assert.match(claims, /grant execute on function public\.ea_factory_claim_project\(text, uuid\) to service_role/);
  assert.match(claims, /grant execute on function public\.ea_factory_release_project\(text, uuid\) to service_role/);
  assert.doesNotMatch(claims, /grant execute[^;]+to (?:anon|authenticated)/);
  assert.doesNotMatch(claims, /drop (?:table|schema)/);
});

test('claim leases expire and only the owning token can release', () => {
  assert.match(claims, /expires_at timestamptz not null/);
  assert.match(claims, /clock_timestamp\(\) \+ interval '15 minutes'/);
  assert.match(claims, /where claim\.expires_at <= clock_timestamp\(\)/);
  assert.match(claims, /where project_id = project_key and owner_token = claim_token/);
  assert.match(previewClaims, /clock_timestamp\(\) \+ interval '15 minutes'/);
  assert.match(previewClaims, /where claim\.expires_at <= clock_timestamp\(\)/);
  assert.match(previewClaims, /where project_id = project_key and owner_token = claim_token/);
});

test('preview claim migration reuses the schema and roles created by the base preview migration', () => {
  assert.match(base, /create schema ea_factory_preview/);
  assert.match(base, /ea_factory_preview_app nologin/);
  assert.match(base, /ea_factory_preview_runtime login/);
  assert.match(previewClaims, /create table ea_factory_preview\.ea_factory_project_claims/);
  assert.match(previewClaims, /grant execute on function ea_factory_preview\.ea_factory_claim_project\(text, uuid\) to ea_factory_preview_app/);
  assert.match(previewClaims, /grant execute on function ea_factory_preview\.ea_factory_release_project\(text, uuid\) to ea_factory_preview_app/);
  assert.doesNotMatch(previewClaims, /create schema|create role|alter role/);
  assert.doesNotMatch(previewClaims, /grant execute[^;]+to ea_factory_preview_runtime/);
  assert.doesNotMatch(previewClaims, /drop (?:table|schema|function)/);
});

test('preview claim table is not exposed through the Data API', () => {
  assert.match(previewClaims, /revoke all on ea_factory_preview\.ea_factory_project_claims from public, anon, authenticated, service_role, ea_factory_preview_runtime, ea_factory_preview_app/);
  assert.doesNotMatch(previewClaims, /create table (?:public|ayf_[a-z0-9_]+)\./);
  assert.doesNotMatch(previewClaims, /grant [^;]+on ea_factory_preview\.ea_factory_project_claims/);
});
