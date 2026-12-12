-- AYF Sandbox only. One successful preparation per receipt, including idempotent success.
begin;
-- Keep the original transition private. Only the receipt wrapper may use
-- its preparer path. Lock membership until the transition completes.
alter function ea_factory_preview.change_delivery(text,text,text,text,text)
  rename to change_delivery_internal;
revoke all on function ea_factory_preview.change_delivery_internal(text,text,text,text,text)
  from public,anon,authenticated,service_role,ea_factory_preview_runtime,ea_factory_preview_app;

create function ea_factory_preview.change_delivery(
  p_org text, p_project text, p_action text, p_artifact text, p_sha text
) returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
  if ea_factory_preview.context_is_valid() is not true
    or p_org is distinct from nullif(current_setting('ea_factory_preview.organization_id',true),'')
  then raise insufficient_privilege; end if;
  perform 1 from ea_factory_preview.memberships where organization_id=p_org
    and actor_email=current_setting('ea_factory_preview.actor_email',true)
    and status='active' and role in ('admin','owner') for share;
  if not found then raise insufficient_privilege; end if;
  return ea_factory_preview.change_delivery_internal(p_org,p_project,p_action,p_artifact,p_sha);
end;
$$;
revoke all on function ea_factory_preview.change_delivery(text,text,text,text,text)
  from public,anon,authenticated,service_role,ea_factory_preview_runtime;
grant execute on function ea_factory_preview.change_delivery(text,text,text,text,text)
  to ea_factory_preview_app;

create function ea_factory_preview.prepare_workload(
  p_org text, p_digest text, p_expiry bigint, p_project text, p_artifact text
) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_existing boolean;
  v_result jsonb;
begin
  if ea_factory_preview.context_is_valid() is not true
    or p_org is distinct from nullif(current_setting('ea_factory_preview.organization_id',true),'')
  then raise insufficient_privilege; end if;
  perform 1 from ea_factory_preview.memberships where organization_id=p_org
    and actor_email=current_setting('ea_factory_preview.actor_email',true)
    and status='active' and role='preparer' for share;
  if not found then raise insufficient_privilege; end if;

  if not ea_factory_preview.consume_workload_receipt(p_org,p_digest,p_expiry)
    or clock_timestamp() >= to_timestamp(p_expiry)
  then raise insufficient_privilege; end if;

  -- Serialize with change_delivery before classifying the transition.
  perform 1 from ea_factory_preview.projects
    where organization_id=p_org and project_id=p_project for update;
  if not found then
    v_result := jsonb_build_object('error','not-found');
    raise sqlstate 'EA409';
  end if;
  select exists(select 1 from ea_factory_preview.deliveries
    where organization_id=p_org and project_id=p_project) into v_existing;
  v_result := ea_factory_preview.change_delivery_internal(p_org,p_project,'prepare',p_artifact,null);
  if v_result ? 'error' then raise sqlstate 'EA409'; end if;
  if v_result->>'artifact' is distinct from p_artifact or v_result->>'sha256' is null
    or v_result->>'status' is null then raise exception 'Invalid preparation response'; end if;
  if clock_timestamp() >= to_timestamp(p_expiry) then raise insufficient_privilege; end if;
  return v_result || jsonb_build_object('freshPreparation',not v_existing);
exception when sqlstate 'EA409' then
  -- PL/pgSQL rolls the entire block back before returning the business error.
  if v_result ? 'error' then return v_result; end if;
  raise;
end;
$$;
revoke all on function ea_factory_preview.prepare_workload(text,text,bigint,text,text)
  from public,anon,authenticated,service_role,ea_factory_preview_runtime;
revoke execute on function ea_factory_preview.consume_workload_receipt(text,text,bigint)
  from ea_factory_preview_app;
grant execute on function ea_factory_preview.prepare_workload(text,text,bigint,text,text)
  to ea_factory_preview_app;
commit;
