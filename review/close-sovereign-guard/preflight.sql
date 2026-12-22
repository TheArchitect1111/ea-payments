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
