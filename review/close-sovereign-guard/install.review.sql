-- REVIEW ONLY: applies to the existing synthetic EACP row, not AYF or production.
-- The owner identity must be separately controlled; never apply while the execution
-- connector can operate as postgres. Existing signed context and RLS are preserved.
begin;
lock table ea_factory_preview.eacp_store in share row exclusive mode;
-- Review-only: run as owner in the isolated AYF Sandbox, with the executor's
-- database write/admin connection already excluded. No preparation creates authority.
do $check$
begin
 if current_user <> 'postgres' then raise exception 'Database owner required'; end if;
 if encode(sha256(convert_to(pg_get_functiondef('ea_factory_preview.authorize_eacp_store_write()'::regprocedure),'UTF8')),'hex')
   <> '093596eaa2d44b6b33994e152fe9324bc86f3d7663a2310e8a1f327b794a5c89'
 then raise exception 'Existing guard changed; stop for independent review'; end if;
 if not exists(select 1 from pg_class where oid=to_regclass('ea_factory_preview.eacp_store') and relrowsecurity and relforcerowsecurity)
 then raise exception 'Existing RLS boundary not verified'; end if;
 if not exists(select 1 from pg_trigger where tgrelid=to_regclass('ea_factory_preview.eacp_store')
 and tgname='factory_preview_authorize_eacp_store_write' and tgenabled='O'
 and tgfoid='ea_factory_preview.authorize_eacp_store_write()'::regprocedure)
 then raise exception 'Existing trigger not verified'; end if;
 if (select count(*) from ea_factory_preview.eacp_store where organization_id='org_preview_ea-factory-synthetic'
 and not (state_json ? 'closeAutomation')) <> 1
 then raise exception 'Unexpected or previously enrolled synthetic tenant; stop'; end if;
end;
$check$;

create or replace function ea_factory_preview.authorize_eacp_store_write()
returns trigger language plpgsql security definer
set search_path to 'pg_catalog', 'ea_factory_preview'
as $function$
declare
  v_org text := nullif(current_setting('ea_factory_preview.organization_id', true), '');
  v_actor text := nullif(current_setting('ea_factory_preview.actor_email', true), '');
  v_role text;
  old_root jsonb;
  new_root jsonb;
  old_m jsonb;
  new_m jsonb;
  item_key text;
  old_item jsonb;
  new_item jsonb;
  field_key text;
  owner_enrollment boolean := false;
begin
  -- On this one existing synthetic tenant, the only owner-only exception is
  -- exact first enrollment. Ordinary writes still require the original signed context.
  if tg_op = 'UPDATE' and old.organization_id = 'org_preview_ea-factory-synthetic'
    and new.organization_id = old.organization_id then
    old_root := old.state_json->'closeAutomation';
    new_root := new.state_json->'closeAutomation';
    old_m := old_root->'mandateV1';
    new_m := new_root->'mandateV1';
    owner_enrollment := session_user = 'postgres'
      and old_root is null
      and jsonb_typeof(new_root) = 'object'
      and new_root = jsonb_build_object('mandateV1', new_m)
      and jsonb_typeof(new_m) = 'object'
      and new_m = jsonb_build_object(
        'mandateDigest', new_m->'mandateDigest', 'commitment', new_m->'commitment',
        'batch', null, 'deployment', null, 'revoked', false)
      and jsonb_typeof(new_m->'mandateDigest') = 'string'
      and jsonb_typeof(new_m->'commitment') = 'string'
      and new_m->>'mandateDigest' ~ '^[a-f0-9]{64}$'
      and new_m->>'commitment' ~ '^[a-f0-9]{64}$'
      and new.version = old.version+1
      and new.state_json->'version' = to_jsonb(new.version)
      and jsonb_typeof(new.state_json->'updatedAt') = 'string'
      and new.state_json - array['closeAutomation','version','updatedAt']
         = old.state_json - array['closeAutomation','version','updatedAt'];
    if owner_enrollment is true then return new; end if;
  end if;

  -- Exact original authorization control (observed hosted definition).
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

  if new.organization_id <> 'org_preview_ea-factory-synthetic' then return new; end if;
  new_root := new.state_json->'closeAutomation';
  if tg_op = 'INSERT' then
    if new_root is not null then raise exception using errcode='42501', message='Owner enrollment required'; end if;
    return new;
  end if;
  old_root := old.state_json->'closeAutomation';
  if old_root is not distinct from new_root then return new; end if;
  if old_root is null or jsonb_typeof(old_root) <> 'object'
    or new_root is null or jsonb_typeof(new_root) <> 'object' then
    raise exception using errcode='42501', message='Close authority cannot be created or removed by runtime';
  end if;
  old_m := old_root->'mandateV1'; new_m := new_root->'mandateV1';
  if jsonb_typeof(old_m) is distinct from 'object'
    or jsonb_typeof(new_m) is distinct from 'object'
    or (new_m - array['batch','deployment','revoked']) is distinct from (old_m - array['batch','deployment','revoked'])
    or jsonb_typeof(new_m->'revoked') is distinct from 'boolean'
    or (old_m->'revoked' = 'true'::jsonb and new_m is distinct from old_m)
    or (old_m->'batch' <> 'null'::jsonb and new_m->'batch' is distinct from old_m->'batch')
    or (old_m->'deployment' <> 'null'::jsonb and new_m->'deployment' is distinct from old_m->'deployment')
    or not (new_m ?& array['batch','deployment','revoked'])
    or ((new_m->'batch' = 'null'::jsonb) is distinct from (new_m->'deployment' = 'null'::jsonb))
    or (new_m->'batch' <> 'null'::jsonb and (jsonb_typeof(new_m->'batch') is distinct from 'string' or coalesce(new_m->>'batch' ~ '^[a-f0-9]{64}$', false) is false))
    or (new_m->'deployment' <> 'null'::jsonb and (jsonb_typeof(new_m->'deployment') is distinct from 'string' or coalesce(new_m->>'deployment' ~ '^dpl_[A-Za-z0-9]+$', false) is false))
    or (new_m->'batch' = 'null'::jsonb and new_m->'revoked' = 'true'::jsonb) then
    raise exception using errcode='42501', message='Close mandate identity and revocation are immutable';
  end if;

  -- Preserve existing batch/request identities, receipts, and session bindings.
  for item_key, old_item in select key,value from jsonb_each(old_root) where key <> 'mandateV1' loop
    new_item := new_root->item_key;
    if jsonb_typeof(old_item) is distinct from 'object' or jsonb_typeof(new_item) is distinct from 'object' then
      raise exception using errcode='42501', message='Close ledger entries cannot be removed';
    end if;
    if item_key like 'batch-%' then
      if new_item is distinct from old_item and not (
        old_item->'revoked' = 'false'::jsonb
        and new_item->'revoked' = 'true'::jsonb
        and new_m->'revoked' = 'true'::jsonb
        and new_item->'batch' = old_item->'batch'
        and new_item = jsonb_build_object('batch',old_item->'batch','revoked',true,'at',new_item->'at','operatorHash',new_item->'operatorHash')
        and jsonb_typeof(new_item->'at') = 'number'
        and coalesce(new_item->>'operatorHash' ~ '^[a-f0-9]{64}$',false)
      ) then raise exception using errcode='42501', message='Close batch may only be revoked'; end if;
    elsif item_key like 'request-%' then
      for field_key in select jsonb_object_keys(old_item) loop
        if field_key = 'sessions' then
          if jsonb_typeof(new_item->'sessions') is distinct from 'object'
            or not ((new_item->'sessions') @> (old_item->'sessions'))
            or ((old_item->'sessions') ? 'deposit' and new_item->'sessions' is distinct from old_item->'sessions') then
            raise exception using errcode='42501', message='Close checkout session cannot be reset';
          end if;
        elsif new_item->field_key is distinct from old_item->field_key then
          raise exception using errcode='42501', message='Close request evidence cannot be overwritten';
        end if;
      end loop;
      if new_m->'revoked' = 'true'::jsonb and new_item is distinct from old_item then
        raise exception using errcode='42501', message='Revoked Close requests cannot be advanced';
      end if;
    else
      if new_item is distinct from old_item then raise exception using errcode='42501', message='Unknown Close ledger record'; end if;
    end if;
  end loop;
  for item_key, new_item in select key,value from jsonb_each(new_root) where key <> 'mandateV1' and not (old_root ? key) loop
    if item_key = 'batch-' || (new_m->>'batch') then
      if new_item->'batch' is distinct from new_m->'batch'
        or new_item->'revoked' is distinct from new_m->'revoked' then
        raise exception using errcode='42501', message='Close batch does not match the one mandate';
      end if;
    elsif item_key ~ '^request-[a-f0-9]{32}$' then
      if new_m->'revoked' = 'true'::jsonb or new_item->'batch' is distinct from new_m->'batch'
        or new_item->'deployment' is distinct from new_m->'deployment'
        or new_item->'revoked' is distinct from 'false'::jsonb then
        raise exception using errcode='42501', message='Close request does not match active mandate';
      end if;
    else
      raise exception using errcode='42501', message='Unexpected Close ledger entry';
    end if;
  end loop;
  return new;
end;
$function$;

-- No grant to app/user roles; owner retains current table-owner authority.
-- The existing attached trigger calls this replaced function, with all old checks.
commit;
