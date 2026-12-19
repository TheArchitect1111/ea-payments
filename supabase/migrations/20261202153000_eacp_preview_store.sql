-- Add tenant-scoped EACP launch persistence to the isolated Factory Preview schema.
-- This is additive and must not be applied to a hosted database without owner review.
begin;

create table ea_factory_preview.eacp_store (
  organization_id text primary key,
  version integer not null check (version >= 1),
  updated_at timestamptz not null,
  state_json jsonb not null check (jsonb_typeof(state_json) = 'object'),
  check (organization_id ~ '^org_preview_[a-z0-9][a-z0-9-]{1,60}$')
);

alter table ea_factory_preview.eacp_store enable row level security;
alter table ea_factory_preview.eacp_store force row level security;

create policy factory_preview_eacp_read
  on ea_factory_preview.eacp_store for select to ea_factory_preview_app
  using (ea_factory_preview.context_is_valid()
    and organization_id = nullif(current_setting('ea_factory_preview.organization_id', true), '')
    and exists (select 1 from ea_factory_preview.memberships m
      where m.organization_id = eacp_store.organization_id
        and m.actor_email = nullif(current_setting('ea_factory_preview.actor_email', true), '')
        and m.status = 'active'));

create policy factory_preview_eacp_insert
  on ea_factory_preview.eacp_store for insert to ea_factory_preview_app
  with check (ea_factory_preview.context_is_valid()
    and organization_id = nullif(current_setting('ea_factory_preview.organization_id', true), '')
    and exists (select 1 from ea_factory_preview.memberships m
      where m.organization_id = eacp_store.organization_id
        and m.actor_email = nullif(current_setting('ea_factory_preview.actor_email', true), '')
        and m.status = 'active' and m.role in ('staff', 'manager', 'admin', 'owner')));

create policy factory_preview_eacp_update
  on ea_factory_preview.eacp_store for update to ea_factory_preview_app
  using (ea_factory_preview.context_is_valid()
    and organization_id = nullif(current_setting('ea_factory_preview.organization_id', true), '')
    and exists (select 1 from ea_factory_preview.memberships m
      where m.organization_id = eacp_store.organization_id
        and m.actor_email = nullif(current_setting('ea_factory_preview.actor_email', true), '')
        and m.status = 'active' and m.role in ('staff', 'manager', 'admin', 'owner')))
  with check (ea_factory_preview.context_is_valid()
    and organization_id = nullif(current_setting('ea_factory_preview.organization_id', true), '')
    and exists (select 1 from ea_factory_preview.memberships m
      where m.organization_id = eacp_store.organization_id
        and m.actor_email = nullif(current_setting('ea_factory_preview.actor_email', true), '')
        and m.status = 'active' and m.role in ('staff', 'manager', 'admin', 'owner')));

create function ea_factory_preview.authorize_eacp_store_write()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, ea_factory_preview
as $factory_eacp_authorize$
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
  if v_role is null or v_role not in ('staff', 'manager', 'admin', 'owner') then
    raise exception using errcode = '42501', message = 'Active staff membership is required to write EACP state';
  end if;
  if tg_op = 'INSERT' then
    if new.version <> 1 then
      raise exception using errcode = '22023', message = 'New EACP state must start at version 1';
    end if;
  elsif new.version <> old.version + 1 then
    raise exception using errcode = '22023', message = 'EACP state version must increase by exactly one';
  end if;
  return new;
end;
$factory_eacp_authorize$;

create trigger factory_preview_authorize_eacp_store_write
  before insert or update on ea_factory_preview.eacp_store
  for each row execute function ea_factory_preview.authorize_eacp_store_write();

revoke all on ea_factory_preview.eacp_store from public, anon, authenticated, service_role;
revoke all on function ea_factory_preview.authorize_eacp_store_write() from public, anon, authenticated, service_role;
grant select, insert, update on ea_factory_preview.eacp_store to ea_factory_preview_app;

commit;
