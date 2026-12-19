begin;

alter table ea_factory_preview.memberships
  drop constraint if exists memberships_role_check;
alter table ea_factory_preview.memberships
  add constraint memberships_role_check
  check (role in ('viewer', 'staff', 'manager', 'admin', 'owner', 'preparer'));

create or replace function ea_factory_preview.change_delivery(p_org text, p_project text, p_action text, p_artifact text, p_sha text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor text := nullif(current_setting('ea_factory_preview.actor_email', true), '');
  v_status text;
  v_delivery ea_factory_preview.deliveries;
  v_role text;
begin
  if not ea_factory_preview.context_is_valid()
    or p_org is distinct from nullif(current_setting('ea_factory_preview.organization_id', true), '') then
    raise insufficient_privilege;
  end if;
  select role into v_role from ea_factory_preview.memberships
    where organization_id = p_org and actor_email = v_actor and status = 'active';
  if v_role is null or v_role not in ('admin', 'owner', 'preparer') then raise insufficient_privilege; end if;
  if v_role = 'preparer' and p_action <> 'prepare' then
    return jsonb_build_object('error', 'preparation-only');
  end if;
  if v_role in ('admin', 'owner') and p_action not in ('prepare', 'approve', 'publish') then
    return jsonb_build_object('error', 'unknown-action');
  end if;

  select status into v_status from ea_factory_preview.projects
    where organization_id = p_org and project_id = p_project for update;
  if not found then return jsonb_build_object('error', 'not-found'); end if;
  if v_status <> 'ACTIVE' then return jsonb_build_object('error', 'paused'); end if;
  select * into v_delivery from ea_factory_preview.deliveries
    where organization_id = p_org and project_id = p_project;
  if p_action = 'prepare' then
    if p_artifact is null or octet_length(p_artifact) > 262144 then return jsonb_build_object('error', 'invalid-artifact'); end if;
    if v_delivery.project_id is not null then
      if v_delivery.artifact = p_artifact then return ea_factory_preview.delivery_payload(v_delivery); end if;
      return jsonb_build_object('error', 'artifact-conflict');
    end if;
    insert into ea_factory_preview.deliveries (organization_id, project_id, artifact, sha256, status, prepared_by)
      values (p_org, p_project, p_artifact, encode(extensions.digest(convert_to(p_artifact, 'UTF8'), 'sha256'), 'hex'), 'awaiting-approval', v_actor)
      returning * into v_delivery;
  elsif p_action in ('approve', 'publish') then
    if v_delivery.project_id is null or p_sha is distinct from v_delivery.sha256 then return jsonb_build_object('error', 'digest-mismatch'); end if;
    if p_action = 'approve' and v_delivery.status = 'awaiting-approval' then
      if v_delivery.prepared_by is null or lower(trim(v_delivery.prepared_by)) = lower(trim(v_actor)) then
        return jsonb_build_object('error', 'independent-approval-required');
      end if;
      update ea_factory_preview.deliveries set status = 'approved', approved_at = clock_timestamp(), approved_by = v_actor
        where organization_id = p_org and project_id = p_project returning * into v_delivery;
    elsif p_action = 'publish' and v_delivery.status <> 'published' then
      if v_delivery.status <> 'approved' or v_delivery.prepared_by is null or v_delivery.approved_by is null
        or lower(trim(v_delivery.prepared_by)) = lower(trim(v_delivery.approved_by)) then
        return jsonb_build_object('error', 'approval-required');
      end if;
      update ea_factory_preview.deliveries set status = 'published', published_at = clock_timestamp()
        where organization_id = p_org and project_id = p_project returning * into v_delivery;
      perform ea_factory_preview.enqueue_delivery_maintenance(p_org, p_project);
    end if;
  else return jsonb_build_object('error', 'unknown-action');
  end if;
  return ea_factory_preview.delivery_payload(v_delivery);
end;
$$;

revoke all on ea_factory_preview.deliveries from ea_factory_preview_runtime;
revoke all on function ea_factory_preview.change_delivery(text,text,text,text,text)
  from public, anon, authenticated, service_role, ea_factory_preview_runtime;
grant execute on function ea_factory_preview.change_delivery(text,text,text,text,text) to ea_factory_preview_app;

commit;
