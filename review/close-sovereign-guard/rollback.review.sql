-- Owner-approved rollback before initial enrollment only. Never remove a live mandate.
begin;
lock table ea_factory_preview.eacp_store in share row exclusive mode;
do $check$
begin
if current_user <> 'postgres' then raise exception 'Owner required'; end if;
if exists(select 1 from ea_factory_preview.eacp_store
where organization_id='org_preview_ea-factory-synthetic' and state_json ? 'closeAutomation')
then raise exception 'Mandate/history exists; rollback cannot remove the safeguard'; end if;
end;
$check$;
CREATE OR REPLACE FUNCTION ea_factory_preview.authorize_eacp_store_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'ea_factory_preview'
AS $function$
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
$function$;
commit;
