-- Isolated Factory Preview only: narrowly scoped EA Guard reviewer access.
-- No role receives general Factory staff/admin grants and no AYF schema is touched.
begin;

alter table ea_factory_preview.memberships drop constraint if exists memberships_role_check;
alter table ea_factory_preview.memberships add constraint memberships_role_check
  check (role in ('viewer', 'staff', 'manager', 'admin', 'owner', 'preparer', 'marketing_reviewer'));

create table ea_factory_preview.marketing_review_assignments (
  organization_id text not null,
  assignment_id uuid not null,
  source_organization_id text not null,
  launch_id text not null,
  reviewer_email text not null,
  key_id text not null,
  public_key_fingerprint text not null,
  prepared_by text not null,
  candidate_json jsonb not null check (jsonb_typeof(candidate_json) = 'object'),
  evidence_json jsonb not null check (jsonb_typeof(evidence_json) = 'object'),
  invitation_hash text,
  status text not null check (status in ('pending', 'enrolled', 'decided', 'revoked')),
  expires_at timestamptz not null,
  created_by text not null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  decision_json jsonb,
  decision_statement_sha256 text,
  decision_signature_sha256 text,
  verified_at timestamptz,
  primary key (organization_id, assignment_id),
  check (organization_id ~ '^org_preview_[a-z0-9][a-z0-9-]{1,60}$'),
  check (source_organization_id ~ '^rec[A-Za-z0-9]{3,}$'),
  check (reviewer_email = lower(reviewer_email) and position('@' in reviewer_email) > 1),
  check (prepared_by = lower(prepared_by) and position('@' in prepared_by) > 1),
  check (created_by = lower(created_by) and position('@' in created_by) > 1),
  check (reviewer_email <> prepared_by),
  check (key_id ~ '^[A-Za-z0-9._:-]{1,96}$'),
  check (public_key_fingerprint ~ '^sha256:[a-f0-9]{64}$'),
  check ((status = 'pending' and invitation_hash is not null and accepted_at is null and decision_json is null) or
         (status = 'enrolled' and invitation_hash is null and accepted_at is not null and decision_json is null) or
         (status = 'decided' and invitation_hash is null and accepted_at is not null and decision_json is not null and
          decision_statement_sha256 ~ '^[a-f0-9]{64}$' and decision_signature_sha256 ~ '^[a-f0-9]{64}$' and verified_at is not null) or
         (status = 'revoked' and invitation_hash is null))
);

create index marketing_review_assignments_reviewer_idx
  on ea_factory_preview.marketing_review_assignments (organization_id, reviewer_email, status, expires_at);

alter table ea_factory_preview.marketing_review_assignments enable row level security;
alter table ea_factory_preview.marketing_review_assignments force row level security;

create policy marketing_review_assignments_select
  on ea_factory_preview.marketing_review_assignments for select to ea_factory_preview_app
  using (ea_factory_preview.context_is_valid()
    and organization_id = nullif(current_setting('ea_factory_preview.organization_id', true), '')
    and exists (select 1 from ea_factory_preview.memberships m
      where m.organization_id = marketing_review_assignments.organization_id
        and m.actor_email = nullif(current_setting('ea_factory_preview.actor_email', true), '')
        and m.status = 'active'
        and ((m.role = 'marketing_reviewer' and reviewer_email = m.actor_email and expires_at > now())
          or m.role in ('owner', 'admin'))));

create policy marketing_review_assignments_insert
  on ea_factory_preview.marketing_review_assignments for insert to ea_factory_preview_app
  with check (ea_factory_preview.context_is_valid()
    and organization_id = nullif(current_setting('ea_factory_preview.organization_id', true), '')
    and created_by = nullif(current_setting('ea_factory_preview.actor_email', true), '')
    and exists (select 1 from ea_factory_preview.memberships m
      where m.organization_id = marketing_review_assignments.organization_id
        and m.actor_email = nullif(current_setting('ea_factory_preview.actor_email', true), '')
        and m.status = 'active' and m.role = 'owner'));

create policy marketing_review_assignments_update
  on ea_factory_preview.marketing_review_assignments for update to ea_factory_preview_app
  using (ea_factory_preview.context_is_valid()
    and organization_id = nullif(current_setting('ea_factory_preview.organization_id', true), '')
    and exists (select 1 from ea_factory_preview.memberships m
      where m.organization_id = marketing_review_assignments.organization_id
        and m.actor_email = nullif(current_setting('ea_factory_preview.actor_email', true), '')
        and m.status = 'active'
        and ((m.role = 'marketing_reviewer' and reviewer_email = m.actor_email and status = 'enrolled' and expires_at > now())
          or m.role = 'owner')))
  with check (ea_factory_preview.context_is_valid()
    and organization_id = nullif(current_setting('ea_factory_preview.organization_id', true), '')
    and exists (select 1 from ea_factory_preview.memberships m
      where m.organization_id = marketing_review_assignments.organization_id
        and m.actor_email = nullif(current_setting('ea_factory_preview.actor_email', true), '')
        and m.status = 'active'
        and ((m.role = 'marketing_reviewer' and reviewer_email = m.actor_email)
          or m.role = 'owner')));

create function ea_factory_preview.authorize_marketing_review_assignment_write()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, ea_factory_preview
as $marketing_review_assignment_guard$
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
  if tg_op = 'INSERT' then
    if v_role is distinct from 'owner' or new.created_by is distinct from v_actor or new.status <> 'pending' then
      raise exception using errcode = '42501', message = 'Owner authorization is required to issue a reviewer invitation';
    end if;
    return new;
  end if;
  if old.organization_id is distinct from new.organization_id or old.assignment_id is distinct from new.assignment_id or
     old.source_organization_id is distinct from new.source_organization_id or old.launch_id is distinct from new.launch_id or
     old.reviewer_email is distinct from new.reviewer_email or old.key_id is distinct from new.key_id or
     old.public_key_fingerprint is distinct from new.public_key_fingerprint or old.prepared_by is distinct from new.prepared_by or
     old.candidate_json is distinct from new.candidate_json or old.evidence_json is distinct from new.evidence_json or
     old.created_by is distinct from new.created_by or old.created_at is distinct from new.created_at or
     old.expires_at is distinct from new.expires_at then
    raise exception using errcode = '42501', message = 'Reviewer assignment pins are immutable';
  end if;
  if v_role = 'owner' and old.status in ('pending', 'enrolled') and new.status = 'revoked' and
     new.invitation_hash is null and new.decision_json is null then
    return new;
  end if;
  -- Enrollment is possible only through the SECURITY DEFINER claim function,
  -- which has already verified the authenticated email, unexpired invitation,
  -- and one-time digest. The role is still checked here as defense in depth.
  if v_role = 'marketing_reviewer' and old.status = 'pending' and new.status = 'enrolled' and
     old.reviewer_email = v_actor and old.expires_at > now() and old.invitation_hash is not null and
     new.invitation_hash is null and new.accepted_at is not null and new.accepted_at <= now() and
     new.decision_json is null then
    return new;
  end if;
  if v_role = 'marketing_reviewer' and old.reviewer_email = v_actor and old.status = 'enrolled' and
     old.expires_at > now() and new.status = 'decided' and old.invitation_hash is null and
     new.invitation_hash is null and new.accepted_at = old.accepted_at and
     new.decision_json is not null and old.decision_json is null and
     new.decision_statement_sha256 ~ '^[a-f0-9]{64}$' and new.decision_signature_sha256 ~ '^[a-f0-9]{64}$' and
     new.verified_at between old.accepted_at and now() then
    return new;
  end if;
  raise exception using errcode = '42501', message = 'Reviewer assignment transition is not authorized';
end;
$marketing_review_assignment_guard$;

create trigger marketing_review_assignment_guard
  before insert or update on ea_factory_preview.marketing_review_assignments
  for each row execute function ea_factory_preview.authorize_marketing_review_assignment_write();

create function ea_factory_preview.claim_marketing_review_assignment(p_assignment_id uuid, p_invitation_hash text)
returns table (source_organization_id text, assignment_id uuid, launch_id text, reviewer_email text, key_id text, public_key_fingerprint text, prepared_by text, candidate_json jsonb, evidence_json jsonb, expires_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog, ea_factory_preview
as $marketing_review_claim$
declare
  v_org text := nullif(current_setting('ea_factory_preview.organization_id', true), '');
  v_actor text := nullif(current_setting('ea_factory_preview.actor_email', true), '');
  v_role text;
  v_row ea_factory_preview.marketing_review_assignments%rowtype;
begin
  if not ea_factory_preview.context_is_valid() or v_org is null or v_actor is null then
    raise exception using errcode = '42501', message = 'Authenticated reviewer context is required';
  end if;
  select * into v_row from ea_factory_preview.marketing_review_assignments
    where organization_id = v_org and assignment_id = p_assignment_id for update;
  if not found or v_row.status <> 'pending' or v_row.expires_at <= now() or
     v_row.reviewer_email <> v_actor or v_row.invitation_hash is distinct from p_invitation_hash then
    raise exception using errcode = '42501', message = 'Reviewer invitation is invalid, expired, revoked, or assigned to another identity';
  end if;
  select role into v_role from ea_factory_preview.memberships
    where organization_id = v_org and actor_email = v_actor and status = 'active';
  if v_role is not null and v_role <> 'marketing_reviewer' then
    raise exception using errcode = '42501', message = 'A reviewer cannot receive this role in an organization where broader access is already active';
  end if;
  insert into ea_factory_preview.memberships (organization_id, actor_email, role, status)
    values (v_org, v_actor, 'marketing_reviewer', 'active')
    on conflict (organization_id, actor_email) do update
      set role = 'marketing_reviewer', status = 'active', updated_at = now()
      where ea_factory_preview.memberships.role = 'marketing_reviewer';
  if not found then
    raise exception using errcode = '42501', message = 'Reviewer role could not be safely assigned';
  end if;
  update ea_factory_preview.marketing_review_assignments set
    status = 'enrolled', invitation_hash = null, accepted_at = now()
    where organization_id = v_org and assignment_id = p_assignment_id;
  return query select v_row.source_organization_id, v_row.assignment_id, v_row.launch_id,
    v_row.reviewer_email, v_row.key_id, v_row.public_key_fingerprint, v_row.prepared_by,
    v_row.candidate_json, v_row.evidence_json, v_row.expires_at;
end;
$marketing_review_claim$;

create function ea_factory_preview.revoke_marketing_review_assignment(p_assignment_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, ea_factory_preview
as $marketing_review_revoke$
declare
  v_org text := nullif(current_setting('ea_factory_preview.organization_id', true), '');
  v_actor text := nullif(current_setting('ea_factory_preview.actor_email', true), '');
  v_row ea_factory_preview.marketing_review_assignments%rowtype;
begin
  if not ea_factory_preview.context_is_valid() or not exists (
    select 1 from ea_factory_preview.memberships m where m.organization_id = v_org and
      m.actor_email = v_actor and m.status = 'active' and m.role = 'owner'
  ) then raise exception using errcode = '42501', message = 'Owner authorization is required to revoke reviewer access'; end if;
  select * into v_row from ea_factory_preview.marketing_review_assignments
    where organization_id = v_org and assignment_id = p_assignment_id for update;
  if not found or v_row.status not in ('pending', 'enrolled') then
    raise exception using errcode = '42501', message = 'Reviewer assignment is missing or already decided';
  end if;
  update ea_factory_preview.marketing_review_assignments set status = 'revoked', invitation_hash = null
    where organization_id = v_org and assignment_id = p_assignment_id;
  if not exists (select 1 from ea_factory_preview.marketing_review_assignments a
    where a.organization_id = v_org and a.reviewer_email = v_row.reviewer_email and a.status = 'enrolled' and a.expires_at > now()) then
    update ea_factory_preview.memberships set status = 'inactive', updated_at = now()
      where organization_id = v_org and actor_email = v_row.reviewer_email and role = 'marketing_reviewer';
  end if;
end;
$marketing_review_revoke$;

revoke all on ea_factory_preview.marketing_review_assignments from public, anon, authenticated, service_role;
revoke all on function ea_factory_preview.authorize_marketing_review_assignment_write() from public, anon, authenticated, service_role;
revoke all on function ea_factory_preview.claim_marketing_review_assignment(uuid,text) from public, anon, authenticated, service_role;
revoke all on function ea_factory_preview.revoke_marketing_review_assignment(uuid) from public, anon, authenticated, service_role;
grant select, insert, update on ea_factory_preview.marketing_review_assignments to ea_factory_preview_app;
grant execute on function ea_factory_preview.claim_marketing_review_assignment(uuid,text) to ea_factory_preview_app;
grant execute on function ea_factory_preview.revoke_marketing_review_assignment(uuid) to ea_factory_preview_app;

commit;
