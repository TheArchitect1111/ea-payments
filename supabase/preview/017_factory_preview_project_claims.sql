begin;

create table ea_factory_preview.ea_factory_project_claims (
  project_id text primary key,
  owner_token uuid not null,
  expires_at timestamptz not null
);

alter table ea_factory_preview.ea_factory_project_claims enable row level security;
revoke all on ea_factory_preview.ea_factory_project_claims from public, anon, authenticated, service_role, ea_factory_preview_runtime, ea_factory_preview_app;

create function ea_factory_preview.ea_factory_claim_project(project_key text, claim_token uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with acquired as (
    insert into ea_factory_preview.ea_factory_project_claims as claim (project_id, owner_token, expires_at)
    values (project_key, claim_token, clock_timestamp() + interval '15 minutes')
    on conflict (project_id) do update
      set owner_token = excluded.owner_token, expires_at = excluded.expires_at
      where claim.expires_at <= clock_timestamp()
    returning 1
  )
  select exists (select 1 from acquired);
$$;

create function ea_factory_preview.ea_factory_release_project(project_key text, claim_token uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with released as (
    delete from ea_factory_preview.ea_factory_project_claims
    where project_id = project_key and owner_token = claim_token
    returning 1
  )
  select exists (select 1 from released);
$$;

revoke all on function ea_factory_preview.ea_factory_claim_project(text, uuid) from public, anon, authenticated, service_role, ea_factory_preview_runtime;
revoke all on function ea_factory_preview.ea_factory_release_project(text, uuid) from public, anon, authenticated, service_role, ea_factory_preview_runtime;
grant execute on function ea_factory_preview.ea_factory_claim_project(text, uuid) to ea_factory_preview_app;
grant execute on function ea_factory_preview.ea_factory_release_project(text, uuid) to ea_factory_preview_app;

commit;
