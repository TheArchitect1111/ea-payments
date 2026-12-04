-- EA Factory Preview only. Draft for isolated Preview acceptance; do not apply to AYF Sandbox
-- until the owner reviews the database role, secret provisioning, and RLS contract.
-- No AYF-private schemas or tables are altered or granted to Factory roles.
begin;

do $factory_roles$
begin
  if exists (select 1 from pg_roles where rolname in ('ea_factory_preview_app', 'ea_factory_preview_runtime')) then
    raise exception 'Factory Preview roles already exist; refusing role reuse with unverified grants or credentials';
  end if;
  execute 'create role ea_factory_preview_app nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls';
  execute 'create role ea_factory_preview_runtime login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls';
end;
$factory_roles$;

do $factory_ayf_boundary$
declare
  v_schema text;
begin
  foreach v_schema in array array['ayf_client_private','ayf_delivery_private','ayf_workflow_private'] loop
    if exists (select 1 from pg_namespace n where n.nspname = v_schema
      and (has_schema_privilege('ea_factory_preview_app', n.oid, 'USAGE')
        or has_schema_privilege('ea_factory_preview_app', n.oid, 'CREATE'))) then
      raise exception 'New Factory role unexpectedly has AYF private schema access: %', v_schema;
    end if;
    if exists (
      select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = v_schema and c.relkind in ('r','p','v','m','f')
        and (has_table_privilege('ea_factory_preview_app', c.oid, 'SELECT')
          or has_table_privilege('ea_factory_preview_app', c.oid, 'INSERT')
          or has_table_privilege('ea_factory_preview_app', c.oid, 'UPDATE')
          or has_table_privilege('ea_factory_preview_app', c.oid, 'DELETE'))
    ) then
      raise exception 'New Factory role unexpectedly has AYF private table access: %', v_schema;
    end if;
  end loop;
end;
$factory_ayf_boundary$;
grant ea_factory_preview_app to ea_factory_preview_runtime;
grant connect on database postgres to ea_factory_preview_runtime;

create schema ea_factory_preview authorization postgres;
revoke all on schema ea_factory_preview from public, anon, authenticated, service_role;
grant usage on schema ea_factory_preview to ea_factory_preview_app;

-- pgcrypto must already be installed in the non-API extensions schema. Fail closed
-- rather than installing/changing a database-wide extension as a side effect.
do $factory_crypto_check$
begin
  if to_regprocedure('extensions.hmac(bytea,bytea,text)') is null then
    raise exception 'Required extensions.hmac(bytea,bytea,text) is unavailable; provision pgcrypto in extensions before applying this migration';
  end if;
end;
$factory_crypto_check$;

create table ea_factory_preview.memberships (
  organization_id text not null,
  actor_email text not null,
  role text not null check (role in ('viewer', 'staff', 'manager', 'admin', 'owner')),
  status text not null check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, actor_email),
  check (organization_id ~ '^org_preview_[a-z0-9][a-z0-9-]{1,60}$'),
  check (actor_email = lower(actor_email) and position('@' in actor_email) > 1)
);

create table ea_factory_preview.projects (
  organization_id text not null,
  project_id text not null,
  portal_slug text not null,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'PAUSED')),
  revision integer not null default 1 check (revision >= 1),
  state_json jsonb not null default '{}'::jsonb check (jsonb_typeof(state_json) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, project_id),
  check (organization_id ~ '^org_preview_[a-z0-9][a-z0-9-]{1,60}$'),
  check (project_id ~ '^proj-syn-[a-z0-9][a-z0-9-]{2,62}$'),
  check (portal_slug ~ '^[a-z0-9][a-z0-9-]{1,62}$')
);
create index factory_preview_projects_updated on ea_factory_preview.projects (organization_id, updated_at desc);

create table ea_factory_preview.project_audit (
  event_id uuid primary key default gen_random_uuid(),
  organization_id text not null,
  project_id text not null,
  actor_email text not null,
  action text not null check (action in ('created', 'module-updated', 'paused', 'resumed')),
  from_status text check (from_status is null or from_status in ('ACTIVE', 'PAUSED')),
  to_status text not null check (to_status in ('ACTIVE', 'PAUSED')),
  revision integer not null check (revision >= 1),
  details_json jsonb not null default '{}'::jsonb check (jsonb_typeof(details_json) = 'object'),
  created_at timestamptz not null default now(),
  foreign key (organization_id, project_id)
    references ea_factory_preview.projects (organization_id, project_id) on delete restrict
);
create index factory_preview_audit_scope on ea_factory_preview.project_audit (organization_id, project_id, revision);

-- The key is provisioned separately by the database owner and the Preview secret
-- manager. It is intentionally never included in this migration or source control.
create table ea_factory_preview.context_signing_keys (
  singleton boolean primary key default true check (singleton),
  secret bytea not null check (octet_length(secret) >= 32),
  created_at timestamptz not null default now()
);

-- Membership and audit RLS applies to the non-owner app role. The narrowly scoped
-- owner functions need table-owner access for authorization lookup and atomic audit writes.
alter table ea_factory_preview.memberships enable row level security;
alter table ea_factory_preview.projects enable row level security;
alter table ea_factory_preview.projects force row level security;
alter table ea_factory_preview.project_audit enable row level security;

-- The caller may set custom GUCs, so identity is accepted only with a short-lived
-- HMAC signature from a secret unavailable to the runtime role.
create function ea_factory_preview.context_is_valid()
returns boolean
language plpgsql
stable
security definer
set search_path = pg_catalog, ea_factory_preview, extensions
as $factory_context$
declare
  v_org text := nullif(current_setting('ea_factory_preview.organization_id', true), '');
  v_actor text := nullif(current_setting('ea_factory_preview.actor_email', true), '');
  v_exp text := nullif(current_setting('ea_factory_preview.context_expires_at', true), '');
  v_sig text := nullif(current_setting('ea_factory_preview.context_signature', true), '');
  v_secret bytea;
  v_payload text;
  v_epoch bigint;
begin
  if v_org is null or v_actor is null or v_exp is null or v_sig is null
     or v_org !~ '^org_preview_[a-z0-9][a-z0-9-]{1,60}$'
     or v_actor !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     or v_actor <> lower(v_actor)
     or v_sig !~ '^[0-9a-f]{64}$' then
    return false;
  end if;
  begin
    v_epoch := v_exp::bigint;
  exception when others then
    return false;
  end;
  if v_epoch < floor(extract(epoch from statement_timestamp()))::bigint
     or v_epoch > floor(extract(epoch from statement_timestamp()))::bigint + 300 then
    return false;
  end if;
  select secret into v_secret from ea_factory_preview.context_signing_keys where singleton = true;
  if v_secret is null then return false; end if;
  v_payload := 'ea_factory_preview:v1' || E'\n' || v_org || E'\n' || v_actor || E'\n' || v_exp;
  return encode(extensions.hmac(convert_to(v_payload, 'UTF8'), v_secret, 'sha256'), 'hex') = v_sig;
exception when others then
  return false;
end;
$factory_context$;

create function ea_factory_preview.context_key_is_configured()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, ea_factory_preview
as $factory_key_status$
  select exists (select 1 from ea_factory_preview.context_signing_keys where singleton = true)
$factory_key_status$;

create policy factory_preview_membership_self_read
  on ea_factory_preview.memberships for select to ea_factory_preview_app
  using (ea_factory_preview.context_is_valid()
    and organization_id = nullif(current_setting('ea_factory_preview.organization_id', true), '')
    and actor_email = nullif(current_setting('ea_factory_preview.actor_email', true), '')
    and status = 'active');

create policy factory_preview_projects_read
  on ea_factory_preview.projects for select to ea_factory_preview_app
  using (ea_factory_preview.context_is_valid()
    and organization_id = nullif(current_setting('ea_factory_preview.organization_id', true), '')
    and exists (select 1 from ea_factory_preview.memberships m
      where m.organization_id = projects.organization_id
        and m.actor_email = nullif(current_setting('ea_factory_preview.actor_email', true), '')
        and m.status = 'active'));

create policy factory_preview_projects_insert
  on ea_factory_preview.projects for insert to ea_factory_preview_app
  with check (ea_factory_preview.context_is_valid()
    and organization_id = nullif(current_setting('ea_factory_preview.organization_id', true), '')
    and exists (select 1 from ea_factory_preview.memberships m
      where m.organization_id = projects.organization_id
        and m.actor_email = nullif(current_setting('ea_factory_preview.actor_email', true), '')
        and m.status = 'active' and m.role in ('admin', 'owner')));

create policy factory_preview_projects_update
  on ea_factory_preview.projects for update to ea_factory_preview_app
  using (ea_factory_preview.context_is_valid()
    and organization_id = nullif(current_setting('ea_factory_preview.organization_id', true), '')
    and exists (select 1 from ea_factory_preview.memberships m
      where m.organization_id = projects.organization_id
        and m.actor_email = nullif(current_setting('ea_factory_preview.actor_email', true), '')
        and m.status = 'active' and m.role in ('staff', 'manager', 'admin', 'owner')))
  with check (ea_factory_preview.context_is_valid()
    and organization_id = nullif(current_setting('ea_factory_preview.organization_id', true), '')
    and exists (select 1 from ea_factory_preview.memberships m
      where m.organization_id = projects.organization_id
        and m.actor_email = nullif(current_setting('ea_factory_preview.actor_email', true), '')
        and m.status = 'active' and m.role in ('staff', 'manager', 'admin', 'owner')));

create policy factory_preview_audit_read
  on ea_factory_preview.project_audit for select to ea_factory_preview_app
  using (ea_factory_preview.context_is_valid()
    and organization_id = nullif(current_setting('ea_factory_preview.organization_id', true), '')
    and exists (select 1 from ea_factory_preview.memberships m
      where m.organization_id = project_audit.organization_id
        and m.actor_email = nullif(current_setting('ea_factory_preview.actor_email', true), '')
        and m.status = 'active'));

create function ea_factory_preview.authorize_project_write()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, ea_factory_preview
as $factory_authorize$
declare
  v_org text := nullif(current_setting('ea_factory_preview.organization_id', true), '');
  v_actor text := nullif(current_setting('ea_factory_preview.actor_email', true), '');
  v_role text;
begin
  if not ea_factory_preview.context_is_valid() or v_org is distinct from new.organization_id then
    raise exception using errcode = '42501', message = 'Valid signed Preview context for this organization is required';
  end if;
  select role into v_role from ea_factory_preview.memberships
    where organization_id = new.organization_id and actor_email = v_actor and status = 'active';
  if tg_op = 'INSERT' then
    if new.revision <> 1 then
      raise exception using errcode = '22023', message = 'New Preview projects must start at revision 1';
    end if;
    new.updated_at := statement_timestamp();
    if v_role is null or v_role not in ('admin', 'owner') then
      raise exception using errcode = '42501', message = 'Admin or owner membership is required to create Preview projects';
    end if;
  else
    if new.revision <> old.revision + 1 then
      raise exception using errcode = '22023', message = 'Preview project revision must increase by exactly one';
    end if;
    new.updated_at := statement_timestamp();
    if new.status is distinct from old.status and (v_role is null or v_role not in ('admin', 'owner')) then
      raise exception using errcode = '42501', message = 'Admin or owner membership is required to change project lifecycle';
    end if;
    if v_role is null or v_role not in ('staff', 'manager', 'admin', 'owner') then
      raise exception using errcode = '42501', message = 'Staff membership is required to update Preview projects';
    end if;
  end if;
  return new;
end;
$factory_authorize$;

create function ea_factory_preview.append_project_audit()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, ea_factory_preview
as $factory_audit$
declare
  v_org text := nullif(current_setting('ea_factory_preview.organization_id', true), '');
  v_actor text := nullif(current_setting('ea_factory_preview.actor_email', true), '');
  v_action text;
  v_from text;
  v_to text;
  v_revision integer;
begin
  if not ea_factory_preview.context_is_valid() or v_org is distinct from new.organization_id then
    raise exception using errcode = '42501', message = 'Valid signed Preview context is required for audit';
  end if;
  if tg_op = 'INSERT' then
    v_action := 'created'; v_from := null; v_to := new.status; v_revision := new.revision;
  else
    v_from := old.status; v_to := new.status; v_revision := new.revision;
    if new.status is distinct from old.status then
      v_action := case when new.status = 'PAUSED' then 'paused' else 'resumed' end;
    else
      v_action := 'module-updated';
    end if;
  end if;
  insert into ea_factory_preview.project_audit
    (organization_id, project_id, actor_email, action, from_status, to_status, revision, details_json)
  values (new.organization_id, new.project_id, v_actor, v_action, v_from, v_to, v_revision,
    jsonb_build_object('source', 'database-trigger'));
  return null;
end;
$factory_audit$;

create trigger factory_preview_authorize_project_write
  before insert or update on ea_factory_preview.projects
  for each row execute function ea_factory_preview.authorize_project_write();
create trigger factory_preview_append_project_audit
  after insert or update on ea_factory_preview.projects
  for each row execute function ea_factory_preview.append_project_audit();

revoke all on all tables in schema ea_factory_preview from public, anon, authenticated, service_role;
revoke all on all sequences in schema ea_factory_preview from public, anon, authenticated, service_role;
revoke all on all functions in schema ea_factory_preview from public, anon, authenticated, service_role;
revoke all on ea_factory_preview.context_signing_keys from ea_factory_preview_app, ea_factory_preview_runtime, public, anon, authenticated, service_role;
grant select on ea_factory_preview.memberships, ea_factory_preview.projects, ea_factory_preview.project_audit to ea_factory_preview_app;
grant insert on ea_factory_preview.projects to ea_factory_preview_app;
grant update (state_json, revision, updated_at, status) on ea_factory_preview.projects to ea_factory_preview_app;
grant execute on function ea_factory_preview.context_is_valid() to ea_factory_preview_app;
grant execute on function ea_factory_preview.context_key_is_configured() to ea_factory_preview_app;

alter default privileges for role postgres in schema ea_factory_preview
  revoke all on tables from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema ea_factory_preview
  revoke execute on functions from public;

-- Owner provisioning is a separate action: generate >=32 random bytes, place the
-- same base64url value in EA_FACTORY_PREVIEW_CONTEXT_SECRET and insert its decoded
-- bytes into context_signing_keys through a secure database-admin channel. Never
-- put this key in this migration, repository, SQL history, logs, or client code.
commit;
