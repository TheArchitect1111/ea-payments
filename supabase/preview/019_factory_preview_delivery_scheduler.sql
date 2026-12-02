begin;

create table ea_factory_preview.delivery_maintenance_jobs (
  organization_id text not null,
  project_id text not null,
  status text not null default 'queued' check (status in ('queued', 'running', 'dead-lettered')),
  attempts integer not null default 0 check (attempts between 0 and 4),
  due_at timestamptz not null default statement_timestamp(),
  owner_token uuid,
  lease_expires_at timestamptz,
  recovered_claims integer not null default 0 check (recovered_claims >= 0),
  last_completed_at timestamptz,
  last_receipt jsonb,
  last_error_sqlstate text,
  primary key (organization_id, project_id),
  foreign key (organization_id, project_id)
    references ea_factory_preview.projects (organization_id, project_id) on delete restrict,
  check ((status = 'running') = (owner_token is not null and lease_expires_at is not null)),
  check ((owner_token is null) = (lease_expires_at is null))
);

alter table ea_factory_preview.delivery_maintenance_jobs enable row level security;
revoke all on ea_factory_preview.delivery_maintenance_jobs
  from public, anon, authenticated, service_role, ea_factory_preview_runtime, ea_factory_preview_app;

create index delivery_maintenance_jobs_due
  on ea_factory_preview.delivery_maintenance_jobs (due_at)
  where status = 'queued';
create index delivery_maintenance_jobs_lease
  on ea_factory_preview.delivery_maintenance_jobs (lease_expires_at)
  where status = 'running';

-- The owner-only publication function calls this in the same transaction as publication.
create function ea_factory_preview.enqueue_delivery_maintenance(p_org text, p_project text)
returns void
language sql
set search_path = pg_catalog
as $$
  insert into ea_factory_preview.delivery_maintenance_jobs (organization_id, project_id)
  values (p_org, p_project)
  on conflict (organization_id, project_id) do nothing;
$$;

create function ea_factory_preview.claim_delivery_maintenance(p_org text default null, p_project text default null)
returns ea_factory_preview.delivery_maintenance_jobs
language plpgsql
set search_path = pg_catalog
as $$
declare
  claimed ea_factory_preview.delivery_maintenance_jobs;
begin
  if (p_org is null) <> (p_project is null) then
    raise exception using errcode = '22023', message = 'A targeted maintenance claim requires both organization and project.';
  end if;

  -- A final interrupted attempt has no retry budget. Reap it without touching a live lease.
  with exhausted as (
    select organization_id, project_id
    from ea_factory_preview.delivery_maintenance_jobs
    where status = 'running' and attempts = 4 and lease_expires_at <= clock_timestamp()
      and (p_org is null or (organization_id = p_org and project_id = p_project))
    order by lease_expires_at
    limit 10
    for update skip locked
  )
  update ea_factory_preview.delivery_maintenance_jobs job
  set status = 'dead-lettered', owner_token = null, lease_expires_at = null,
      last_error_sqlstate = '57014'
  from exhausted
  where (job.organization_id, job.project_id) = (exhausted.organization_id, exhausted.project_id);

  with candidate as (
    select organization_id, project_id
    from ea_factory_preview.delivery_maintenance_jobs
    where attempts < 4 and (p_org is null or (organization_id = p_org and project_id = p_project))
      and ((status = 'queued' and due_at <= clock_timestamp())
        or (status = 'running' and lease_expires_at <= clock_timestamp()))
    order by case when status = 'running' then lease_expires_at else due_at end,
      organization_id, project_id
    limit 1
    for update skip locked
  )
  update ea_factory_preview.delivery_maintenance_jobs job
  set status = 'running', attempts = job.attempts + 1, owner_token = gen_random_uuid(),
      lease_expires_at = clock_timestamp() + interval '1 minute',
      recovered_claims = job.recovered_claims + case when job.status = 'running' then 1 else 0 end
  from candidate
  where (job.organization_id, job.project_id) = (candidate.organization_id, candidate.project_id)
  returning job.* into claimed;

  return claimed;
end;
$$;

create function ea_factory_preview.execute_delivery_maintenance(p_org text, p_project text, p_token uuid)
returns boolean
language plpgsql
set search_path = pg_catalog
as $$
declare
  claimed ea_factory_preview.delivery_maintenance_jobs;
  receipt jsonb;
  error_sqlstate text;
begin
  select * into claimed
  from ea_factory_preview.delivery_maintenance_jobs
  where organization_id = p_org and project_id = p_project
    and status = 'running' and owner_token = p_token and lease_expires_at > clock_timestamp()
  for update;
  if not found then
    return false;
  end if;

  -- Receipt and job outcome commit together. A failed action is rolled back
  -- by the exception block before the retry outcome is saved.
  begin
    receipt := ea_factory_preview.maintain_delivery(p_org, p_project);
    if jsonb_typeof(receipt) is distinct from 'object' then
      raise exception using errcode = '22023', message = 'Maintenance did not return a receipt.';
    end if;
  exception when others then
    get stacked diagnostics error_sqlstate = returned_sqlstate;
  end;

  if error_sqlstate is not null then
    update ea_factory_preview.delivery_maintenance_jobs
    set status = case when attempts = 4 then 'dead-lettered' else 'queued' end,
        due_at = clock_timestamp() + make_interval(secs => 15 * (1 << (attempts - 1))),
        owner_token = null, lease_expires_at = null, last_error_sqlstate = error_sqlstate
    where organization_id = p_org and project_id = p_project;
    return false;
  end if;

  update ea_factory_preview.delivery_maintenance_jobs
  set status = 'queued', attempts = 0, due_at = clock_timestamp() + interval '15 minutes',
      owner_token = null, lease_expires_at = null, last_completed_at = clock_timestamp(),
      last_receipt = receipt, last_error_sqlstate = null
  where organization_id = p_org and project_id = p_project;
  return true;
end;
$$;

-- Called by pg_cron as a standalone CALL. A lost worker leaves a committed
-- claim for the next run to reclaim after the lease expires.
create procedure ea_factory_preview.drain_delivery_maintenance()
language plpgsql
as $$
declare
  claimed ea_factory_preview.delivery_maintenance_jobs;
begin
  for i in 1..10 loop
    claimed := ea_factory_preview.claim_delivery_maintenance();
    commit;
    exit when claimed.owner_token is null;
    perform ea_factory_preview.execute_delivery_maintenance(
      claimed.organization_id, claimed.project_id, claimed.owner_token
    );
    commit;
  end loop;
end;
$$;

revoke execute on function ea_factory_preview.enqueue_delivery_maintenance(text, text),
  ea_factory_preview.claim_delivery_maintenance(text, text),
  ea_factory_preview.execute_delivery_maintenance(text, text, uuid)
  from public, anon, authenticated, service_role, ea_factory_preview_runtime, ea_factory_preview_app;
revoke execute on procedure ea_factory_preview.drain_delivery_maintenance()
  from public, anon, authenticated, service_role, ea_factory_preview_runtime, ea_factory_preview_app;

commit;
