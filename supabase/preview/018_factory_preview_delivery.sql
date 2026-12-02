begin;

create table ea_factory_preview.deliveries (
  organization_id text not null,
  project_id text not null,
  artifact text not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  status text not null check (status in ('awaiting-approval', 'approved', 'published')),
  prepared_at timestamptz not null default clock_timestamp(),
  approved_by text,
  approved_at timestamptz,
  published_at timestamptz,
  maintenance_receipt jsonb,
  primary key (organization_id, project_id),
  foreign key (organization_id, project_id)
    references ea_factory_preview.projects (organization_id, project_id),
  check (octet_length(artifact) between 1 and 262144),
  check ((status = 'awaiting-approval' and approved_by is null and approved_at is null)
    or (status <> 'awaiting-approval' and approved_by is not null and approved_at is not null)),
  check ((status = 'published') = (published_at is not null))
);

alter table ea_factory_preview.deliveries enable row level security;
revoke all on ea_factory_preview.deliveries from public, anon, authenticated, service_role, ea_factory_preview_app, ea_factory_preview_runtime;

create function ea_factory_preview.delivery_payload(row_data ea_factory_preview.deliveries)
returns jsonb language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'artifact', row_data.artifact, 'sha256', row_data.sha256, 'status', row_data.status,
    'preparedAt', row_data.prepared_at, 'approvedAt', row_data.approved_at,
    'publishedAt', row_data.published_at, 'maintenance', row_data.maintenance_receipt
  );
$$;

create function ea_factory_preview.change_delivery(p_org text, p_project text, p_action text, p_artifact text, p_sha text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor text := nullif(current_setting('ea_factory_preview.actor_email', true), '');
  v_status text;
  v_delivery ea_factory_preview.deliveries;
begin
  if not ea_factory_preview.context_is_valid()
    or p_org is distinct from nullif(current_setting('ea_factory_preview.organization_id', true), '')
    or not exists (select 1 from ea_factory_preview.memberships
      where organization_id = p_org and actor_email = v_actor and status = 'active' and role in ('admin', 'owner'))
  then raise insufficient_privilege; end if;

  select status into v_status from ea_factory_preview.projects
    where organization_id = p_org and project_id = p_project for update;
  if not found then return jsonb_build_object('error', 'not-found'); end if;
  if v_status <> 'ACTIVE' then return jsonb_build_object('error', 'paused'); end if;
  select * into v_delivery from ea_factory_preview.deliveries
    where organization_id = p_org and project_id = p_project;

  if p_action = 'prepare' then
    if p_artifact is null or octet_length(p_artifact) > 262144 then
      return jsonb_build_object('error', 'invalid-artifact');
    end if;
    if v_delivery.project_id is not null then
      if v_delivery.artifact = p_artifact then return ea_factory_preview.delivery_payload(v_delivery); end if;
      return jsonb_build_object('error', 'artifact-conflict');
    end if;
    insert into ea_factory_preview.deliveries (organization_id, project_id, artifact, sha256, status)
      values (p_org, p_project, p_artifact, encode(extensions.digest(convert_to(p_artifact, 'UTF8'), 'sha256'), 'hex'), 'awaiting-approval')
      returning * into v_delivery;
  elsif p_action in ('approve', 'publish') then
    if v_delivery.project_id is null or p_sha is distinct from v_delivery.sha256 then
      return jsonb_build_object('error', 'digest-mismatch');
    end if;
    if p_action = 'approve' and v_delivery.status = 'awaiting-approval' then
      update ea_factory_preview.deliveries set status = 'approved', approved_at = clock_timestamp(), approved_by = v_actor
        where organization_id = p_org and project_id = p_project returning * into v_delivery;
    elsif p_action = 'publish' and v_delivery.status <> 'published' then
      if v_delivery.status <> 'approved' then return jsonb_build_object('error', 'approval-required'); end if;
      update ea_factory_preview.deliveries set status = 'published', published_at = clock_timestamp()
        where organization_id = p_org and project_id = p_project returning * into v_delivery;
      perform ea_factory_preview.enqueue_delivery_maintenance(p_org, p_project);
    end if;
  else return jsonb_build_object('error', 'unknown-action');
  end if;
  return ea_factory_preview.delivery_payload(v_delivery);
end;
$$;

create function ea_factory_preview.read_delivery(p_org text, p_project text, p_slug text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select ea_factory_preview.delivery_payload(d)
  from ea_factory_preview.deliveries d
  join ea_factory_preview.projects p using (organization_id, project_id)
  where d.organization_id = p_org and d.project_id = p_project
    and p.portal_slug = p_slug and p.status = 'ACTIVE' and d.status = 'published'
    and ea_factory_preview.context_is_valid()
    and p_org = nullif(current_setting('ea_factory_preview.organization_id', true), '')
    and exists (select 1 from ea_factory_preview.memberships
      where organization_id = p_org and status = 'active'
        and actor_email = nullif(current_setting('ea_factory_preview.actor_email', true), ''));
$$;

create function ea_factory_preview.maintain_delivery(p_org text, p_project text)
returns jsonb
language plpgsql set search_path = ''
as $$
declare
  v_delivery ea_factory_preview.deliveries;
  v_receipt jsonb;
begin
  select * into v_delivery from ea_factory_preview.deliveries
    where organization_id = p_org and project_id = p_project and status = 'published'
    for update;
  if not found then raise exception 'Published delivery is unavailable'; end if;
  if encode(extensions.digest(convert_to(v_delivery.artifact, 'UTF8'), 'sha256'), 'hex') <> v_delivery.sha256 then
    raise exception 'Published delivery failed integrity validation';
  end if;
  v_receipt := jsonb_build_object('status', 'verified', 'sha256', v_delivery.sha256, 'verifiedAt', clock_timestamp());
  update ea_factory_preview.deliveries set maintenance_receipt = v_receipt
    where organization_id = p_org and project_id = p_project;
  return v_receipt;
end;
$$;

revoke all on function ea_factory_preview.delivery_payload(ea_factory_preview.deliveries) from public, anon, authenticated, service_role;
revoke all on function ea_factory_preview.change_delivery(text,text,text,text,text) from public, anon, authenticated, service_role;
revoke all on function ea_factory_preview.read_delivery(text,text,text) from public, anon, authenticated, service_role;
revoke all on function ea_factory_preview.maintain_delivery(text,text) from public, anon, authenticated, service_role, ea_factory_preview_app, ea_factory_preview_runtime;
grant execute on function ea_factory_preview.change_delivery(text,text,text,text,text) to ea_factory_preview_app;
grant execute on function ea_factory_preview.read_delivery(text,text,text) to ea_factory_preview_app;

commit;
