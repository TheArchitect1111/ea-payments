import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migrationsDir = path.join(root, 'supabase', 'migrations');
const migrationFile = readdirSync(migrationsDir).find(name => name.endsWith('_ea_factory_preview.sql'));
assert.ok(migrationFile, 'EA Factory Preview migration exists');
const stripBom = value => value.charCodeAt(0) === 0xfeff ? value.slice(1) : value;
const sql = stripBom(readFileSync(path.join(migrationsDir, migrationFile), 'utf8')).toLowerCase();
const config = readFileSync(path.join(root, 'supabase', 'config.toml'), 'utf8').toLowerCase();
const policyTests = stripBom(readFileSync(path.join(root, 'supabase', 'tests', 'ea_factory_preview_rls.test.sql'), 'utf8')).toLowerCase();

test('migration scopes objects to the private Preview schema without Data API exposure or AYF ACL changes', () => {
  assert.match(sql, /create schema ea_factory_preview/);
  for (const table of ['memberships', 'projects', 'project_audit', 'context_signing_keys']) assert.match(sql, new RegExp(`create table ea_factory_preview\\.${table}`));
  assert.doesNotMatch(sql, /create table\s+(?:public|ayf_[a-z0-9_]+)\./);
  assert.doesNotMatch(config, /ea_factory_preview/);
  assert.doesNotMatch(sql, /(?:create|alter|drop)\s+(?:table|schema)\s+ayf_(?:client|delivery|workflow)_private/i);
  assert.doesNotMatch(sql, /(?:grant|revoke)\s+[^;]+\s+on\s+(?:schema|all tables in schema)\s+ayf_(?:client|delivery|workflow)_private/i);
});

test('PL/pgSQL blocks terminate with END; and existing roles are refused', () => {
  const blocks = [...sql.matchAll(/\bdo\s+\$([a-z0-9_]+)\$([\s\S]*?)\$\1\$;/gi)];
  assert.ok(blocks.length >= 3);
  for (const block of blocks) assert.match(block[2].trim(), /end;\s*$/i, `DO block ${block[1]} must end with END;`);
  assert.match(sql, /refusing role reuse with unverified grants or credentials/);
  assert.match(sql, /ea_factory_preview_app nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls/);
  assert.match(sql, /ea_factory_preview_runtime login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls/);
  assert.match(sql, /has_schema_privilege\('ea_factory_preview_app', n\.oid, 'usage'\)/);
  assert.match(sql, /has_table_privilege\('ea_factory_preview_app', c\.oid, 'delete'\)/);
});

test('RLS requires signed short-lived tenant context and checks membership roles', () => {
  for (const table of ['memberships', 'projects', 'project_audit']) {
    assert.match(sql, new RegExp(`alter table ea_factory_preview\\.${table} enable row level security`));
  }
  assert.match(sql, /alter table ea_factory_preview\.projects force row level security/);
  assert.doesNotMatch(sql, /alter table ea_factory_preview\.(?:memberships|project_audit|context_signing_keys) force row level security/);
  assert.match(sql, /context_is_valid\(\)/);
  assert.match(sql, /extensions\.hmac\(/);
  assert.match(sql, /context_signature/);
  assert.match(sql, /context_expires_at/);
  assert.match(sql, /m\.role in \('admin', 'owner'\)/);
  assert.match(sql, /m\.role in \('staff', 'manager', 'admin', 'owner'\)/);
  assert.match(sql, /admin or owner membership is required to change project lifecycle/);
  assert.doesNotMatch(sql, /create policy[^;]+projects[^;]+for all/i);
});

test('project mutations are role-gated and atomically audited with no direct audit insert or project delete', () => {
  assert.match(sql, /create trigger factory_preview_append_project_audit\s+after insert or update on ea_factory_preview\.projects/);
  assert.match(sql, /insert into ea_factory_preview\.project_audit/);
  assert.match(sql, /security definer\s+set search_path = pg_catalog, ea_factory_preview\s+as \$factory_audit\$/);
  assert.match(sql, /grant insert on ea_factory_preview\.projects to ea_factory_preview_app/);
  assert.match(sql, /grant update \(state_json, revision, updated_at, status\) on ea_factory_preview\.projects to ea_factory_preview_app/);
  assert.doesNotMatch(sql, /grant\s+[^;]*delete[^;]*on ea_factory_preview\.projects/i);
  assert.doesNotMatch(sql, /grant\s+[^;]*insert[^;]*on ea_factory_preview\.project_audit/i);
  assert.match(sql, /revoke all on all functions in schema ea_factory_preview from public, anon, authenticated, service_role/);
  assert.match(policyTests, /tenant a cannot create a project in tenant b/);
  assert.match(policyTests, /rollback removes matching audit event/);
  assert.match(policyTests, /runtime cannot rewrite immutable project identity fields/);
  assert.match(policyTests, /project revisions cannot be skipped/);
});

test('migration is transactional, keeps the HMAC key out of source, and preserves AYF ACLs', () => {
  assert.ok(sql.indexOf('begin;') < sql.indexOf('do $factory_roles$'), 'outer transaction begins before role creation');
  assert.match(sql, /commit;\s*$/);
  assert.match(sql, /context_signing_keys/);
  assert.match(sql, /owner provisioning is a separate action/);
  assert.doesNotMatch(sql, /insert into ea_factory_preview\.context_signing_keys/);
  assert.doesNotMatch(sql, /(?:grant|revoke)\s+[^;]+\s+on\s+(?:schema|all tables in schema)\s+ayf_/i);
});

test('independent approval migration grants preparers prepare-only database authority', () => {
  const approvalSql = readFileSync(path.join(root, 'supabase', 'preview', '020_factory_preview_independent_approval.sql'), 'utf8').toLowerCase();
  assert.match(approvalSql, /role in \('admin', 'owner', 'preparer'\)/);
  assert.match(approvalSql, /role = 'preparer'[\s\S]*p_action <> 'prepare'[\s\S]*preparation-only/);
  assert.match(approvalSql, /revoke all on ea_factory_preview\.deliveries from ea_factory_preview_runtime/);
  assert.match(approvalSql, /grant execute on function ea_factory_preview\.change_delivery[\s\S]*to ea_factory_preview_app/);
  assert.match(approvalSql, /prepared_by/);
  assert.match(approvalSql, /independent-approval-required/);
});
