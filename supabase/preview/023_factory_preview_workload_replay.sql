-- AYF Sandbox only: never apply to production or an unrelated database.
begin;
create table ea_factory_preview.workload_receipts (
  digest text primary key check (digest ~ '^[0-9a-f]{64}$'),
  organization_id text not null,
  expires_at timestamptz not null
);
alter table ea_factory_preview.workload_receipts enable row level security;
revoke all on ea_factory_preview.workload_receipts from public, anon, authenticated, service_role, ea_factory_preview_app, ea_factory_preview_runtime;
create function ea_factory_preview.consume_workload_receipt(p_org text, p_digest text, p_expiry bigint)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  v_actor text := nullif(current_setting('ea_factory_preview.actor_email',true),'');
  v_now timestamptz := clock_timestamp();
  v_consumed boolean;
begin
  if not ea_factory_preview.context_is_valid()
    or p_org is distinct from nullif(current_setting('ea_factory_preview.organization_id',true),'')
    or not exists (select 1 from ea_factory_preview.memberships
      where organization_id=p_org and actor_email=v_actor and status='active' and role='preparer')
  then raise insufficient_privilege; end if;
  if p_digest is null or p_digest !~ '^[0-9a-f]{64}$' or p_expiry is null
    or p_expiry <= extract(epoch from v_now)
    or p_expiry > extract(epoch from v_now)+300 then return false; end if;
  delete from ea_factory_preview.workload_receipts where expires_at <= v_now;
  insert into ea_factory_preview.workload_receipts(digest,organization_id,expires_at)
    values(p_digest,p_org,to_timestamp(p_expiry)) on conflict(digest) do nothing
    returning true into v_consumed;
  return coalesce(v_consumed,false);
end;
$$;
revoke all on function ea_factory_preview.consume_workload_receipt(text,text,bigint)
  from public,anon,authenticated,service_role,ea_factory_preview_runtime;
grant execute on function ea_factory_preview.consume_workload_receipt(text,text,bigint) to ea_factory_preview_app;
commit;
