begin;

create table public.ea_factory_project_claims (
  project_id text primary key,
  owner_token uuid not null,
  expires_at timestamptz not null
);

alter table public.ea_factory_project_claims enable row level security;
revoke all on public.ea_factory_project_claims from public, anon, authenticated, service_role;

create function public.ea_factory_claim_project(project_key text, claim_token uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with acquired as (
    insert into public.ea_factory_project_claims as claim (project_id, owner_token, expires_at)
    values (project_key, claim_token, clock_timestamp() + interval '15 minutes')
    on conflict (project_id) do update
      set owner_token = excluded.owner_token, expires_at = excluded.expires_at
      where claim.expires_at <= clock_timestamp()
    returning 1
  )
  select exists (select 1 from acquired);
$$;

create function public.ea_factory_release_project(project_key text, claim_token uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with released as (
    delete from public.ea_factory_project_claims
    where project_id = project_key and owner_token = claim_token
    returning 1
  )
  select exists (select 1 from released);
$$;

revoke all on function public.ea_factory_claim_project(text, uuid) from public, anon, authenticated;
revoke all on function public.ea_factory_release_project(text, uuid) from public, anon, authenticated;
grant execute on function public.ea_factory_claim_project(text, uuid) to service_role;
grant execute on function public.ea_factory_release_project(text, uuid) to service_role;

commit;
