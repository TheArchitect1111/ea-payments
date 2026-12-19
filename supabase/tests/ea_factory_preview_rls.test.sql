begin;
select plan(22);

-- Disposable pgTAP fixtures; the enclosing transaction is always rolled back.
insert into ea_factory_preview.context_signing_keys (singleton, secret)
values (true, decode(repeat('2a', 32), 'hex'));
insert into ea_factory_preview.memberships (organization_id, actor_email, role, status) values
  ('org_preview_tenant-a', 'a@example.invalid', 'admin', 'active'),
  ('org_preview_tenant-a', 'staff@example.invalid', 'staff', 'active'),
  ('org_preview_tenant-a', 'viewer@example.invalid', 'viewer', 'active'),
  ('org_preview_tenant-b', 'b@example.invalid', 'admin', 'active');

-- Test-only signed-context helper. This temporary SECURITY DEFINER fixture is
-- rolled back with the test and is not part of the production migration.
create function pg_temp.set_factory_test_context(p_org text, p_actor text)
returns void language plpgsql security definer
set search_path = pg_catalog, ea_factory_preview, extensions, pg_temp
as $test_context$
declare
  v_exp text := (floor(extract(epoch from statement_timestamp()))::bigint + 120)::text;
  v_secret bytea;
  v_payload text;
begin
  select secret into v_secret from ea_factory_preview.context_signing_keys where singleton;
  v_payload := 'ea_factory_preview:v1' || E'\n' || p_org || E'\n' || p_actor || E'\n' || v_exp;
  perform set_config('ea_factory_preview.organization_id', p_org, true);
  perform set_config('ea_factory_preview.actor_email', p_actor, true);
  perform set_config('ea_factory_preview.context_expires_at', v_exp, true);
  perform set_config('ea_factory_preview.context_signature',
    encode(extensions.hmac(convert_to(v_payload, 'UTF8'), v_secret, 'sha256'), 'hex'), true);
end;
$test_context$;
grant execute on function pg_temp.set_factory_test_context(text, text) to ea_factory_preview_app;

select pg_temp.set_factory_test_context('org_preview_tenant-a', 'a@example.invalid');
insert into ea_factory_preview.projects (organization_id, project_id, portal_slug, state_json)
values ('org_preview_tenant-a', 'proj-syn-test-project-a', 'tenant-a', '{"synthetic":true}'::jsonb);
select pg_temp.set_factory_test_context('org_preview_tenant-b', 'b@example.invalid');
insert into ea_factory_preview.projects (organization_id, project_id, portal_slug, state_json)
values ('org_preview_tenant-b', 'proj-syn-test-project-b', 'tenant-b', '{"synthetic":true}'::jsonb);
select pg_temp.set_factory_test_context('org_preview_tenant-a', 'a@example.invalid');
set local role ea_factory_preview_app;
select throws_ok(
  $$insert into ea_factory_preview.projects (organization_id, project_id, portal_slug) values ('org_preview_tenant-b','proj-syn-cross-tenant','tenant-b')$$,
  '42501', null, 'tenant A cannot create a project in tenant B');

select is((select count(*)::integer from ea_factory_preview.projects where organization_id = 'org_preview_tenant-a'), 1, 'tenant A can read its project');
select is((select count(*)::integer from ea_factory_preview.projects where organization_id = 'org_preview_tenant-b'), 0, 'tenant A cannot read tenant B project');
select is((select count(*)::integer from ea_factory_preview.memberships where organization_id = 'org_preview_tenant-b'), 0, 'tenant A cannot read tenant B membership');
select ok(not has_schema_privilege('ea_factory_preview_app', 'ayf_client_private', 'USAGE'), 'no AYF client schema usage');
select ok(not has_schema_privilege('ea_factory_preview_app', 'ayf_delivery_private', 'USAGE'), 'no AYF delivery schema usage');
select ok(not has_schema_privilege('ea_factory_preview_app', 'ayf_workflow_private', 'USAGE'), 'no AYF workflow schema usage');
select ok(not exists (
  select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('ayf_client_private','ayf_delivery_private','ayf_workflow_private')
    and c.relkind in ('r','p','v','m','f')
    and (has_table_privilege('ea_factory_preview_app', c.oid, 'SELECT') or has_table_privilege('ea_factory_preview_app', c.oid, 'INSERT')
      or has_table_privilege('ea_factory_preview_app', c.oid, 'UPDATE') or has_table_privilege('ea_factory_preview_app', c.oid, 'DELETE'))
), 'no privileges on AYF private tables');

-- Caller-set GUCs without a valid HMAC cannot impersonate even the tenant's admin.
select set_config('ea_factory_preview.context_signature', repeat('0', 64), true);
select is((select count(*)::integer from ea_factory_preview.projects), 0, 'forged session variables do not establish identity');
select pg_temp.set_factory_test_context('org_preview_tenant-a', 'viewer@example.invalid');
select throws_ok(
  $$insert into ea_factory_preview.projects (organization_id, project_id, portal_slug) values ('org_preview_tenant-a','proj-syn-viewer-create','viewer-create')$$,
  '42501', null, 'viewer cannot create projects');

select pg_temp.set_factory_test_context('org_preview_tenant-a', 'staff@example.invalid');
update ea_factory_preview.projects set state_json = state_json || '{"updated":true}'::jsonb, revision = revision + 1
where organization_id = 'org_preview_tenant-a' and project_id = 'proj-syn-test-project-a';
select is((select count(*)::integer from ea_factory_preview.project_audit where organization_id = 'org_preview_tenant-a' and project_id = 'proj-syn-test-project-a'), 2, 'authorized project update has its audit row in the same statement');
select throws_ok(
  $$update ea_factory_preview.projects set portal_slug = 'rewritten' where organization_id = 'org_preview_tenant-a' and project_id = 'proj-syn-test-project-a'$$,
  '42501', null, 'runtime cannot rewrite immutable project identity fields');
select throws_ok(
  $$update ea_factory_preview.projects set revision = revision + 2 where organization_id = 'org_preview_tenant-a' and project_id = 'proj-syn-test-project-a'$$,
  '22023', 'Preview project revision must increase by exactly one', 'project revisions cannot be skipped');


savepoint preview_rollback_probe;
update ea_factory_preview.projects set state_json = state_json || '{"rolledBack":true}'::jsonb, revision = revision + 1
where organization_id = 'org_preview_tenant-a' and project_id = 'proj-syn-test-project-a';
rollback to savepoint preview_rollback_probe;
select is((select revision from ea_factory_preview.projects where organization_id = 'org_preview_tenant-a' and project_id = 'proj-syn-test-project-a'), 2, 'rollback restores project revision');
select is((select count(*)::integer from ea_factory_preview.project_audit where organization_id = 'org_preview_tenant-a' and project_id = 'proj-syn-test-project-a'), 2, 'rollback removes matching audit event');

reset role;
create function pg_temp.fail_factory_audit() returns trigger language plpgsql as $fail_audit$
begin raise exception using errcode = 'P0001', message = 'deliberate audit fault'; end;
$fail_audit$;
create trigger test_fail_factory_audit before insert on ea_factory_preview.project_audit
for each row execute function pg_temp.fail_factory_audit();
set local role ea_factory_preview_app;
select throws_ok(
  $$update ea_factory_preview.projects set state_json = state_json || '{"mustFail":true}'::jsonb, revision = revision + 1 where organization_id = 'org_preview_tenant-a' and project_id = 'proj-syn-test-project-a'$$,
  'P0001', 'deliberate audit fault', 'audit failure aborts the project update');
select is((select revision from ea_factory_preview.projects where organization_id = 'org_preview_tenant-a' and project_id = 'proj-syn-test-project-a'), 2, 'audit failure leaves project unchanged');
select is((select count(*)::integer from ea_factory_preview.project_audit where organization_id = 'org_preview_tenant-a' and project_id = 'proj-syn-test-project-a'), 2, 'audit failure leaves audit history unchanged');

reset role;
drop trigger test_fail_factory_audit on ea_factory_preview.project_audit;
set local role ea_factory_preview_app;
select pg_temp.set_factory_test_context('org_preview_tenant-a', 'staff@example.invalid');
select throws_ok(
  $$update ea_factory_preview.projects set status = 'PAUSED', revision = revision + 1 where organization_id = 'org_preview_tenant-a' and project_id = 'proj-syn-test-project-a'$$,
  '42501', 'Admin or owner membership is required to change project lifecycle', 'staff cannot pause projects');
select throws_ok(
  $$insert into ea_factory_preview.project_audit (organization_id, project_id, actor_email, action, to_status, revision) values ('org_preview_tenant-a','proj-syn-test-project-a','staff@example.invalid','module-updated','ACTIVE',3)$$,
  '42501', null, 'runtime cannot forge audit rows');
select throws_ok(
  $$update ea_factory_preview.project_audit set details_json='{"changed":true}'::jsonb$$,
  '42501', null, 'runtime cannot mutate append-only audit history');
select set_config('ea_factory_preview.context_signature', repeat('0', 64), true);
select is((select count(*)::integer from ea_factory_preview.projects), 0, 'tampered signature fails closed');

select * from finish();
rollback;