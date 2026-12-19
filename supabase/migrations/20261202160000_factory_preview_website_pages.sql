-- Additive, isolated Factory Preview website storage.
-- Do not apply to a hosted database without the Preview database owner's review.
begin;

create table ea_factory_preview.website_pages (
  organization_id text not null,
  project_id text not null,
  portal_slug text not null,
  page_id text not null,
  title text not null check (title = 'Home'),
  status text not null check (status = 'published'),
  puck_data jsonb not null check (jsonb_typeof(puck_data) = 'object'),
  published_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  primary key (organization_id, project_id),
  unique (portal_slug),
  unique (page_id),
  foreign key (organization_id, project_id)
    references ea_factory_preview.projects (organization_id, project_id) on delete restrict,
  check (organization_id ~ '^org_preview_[a-z0-9][a-z0-9-]{1,60}$'),
  check (project_id ~ '^proj-syn-[a-z0-9][a-z0-9-]{2,62}$'),
  check (portal_slug ~ '^[a-z0-9][a-z0-9-]{1,62}$')
);

alter table ea_factory_preview.website_pages enable row level security;
alter table ea_factory_preview.website_pages force row level security;

create policy factory_preview_website_page_read
  on ea_factory_preview.website_pages for select to ea_factory_preview_app
  using (ea_factory_preview.context_is_valid()
    and organization_id = nullif(current_setting('ea_factory_preview.organization_id', true), '')
    and exists (
      select 1 from ea_factory_preview.memberships m
      where m.organization_id = website_pages.organization_id
        and m.actor_email = nullif(current_setting('ea_factory_preview.actor_email', true), '')
        and m.status = 'active'
    ));

create policy factory_preview_website_page_insert
  on ea_factory_preview.website_pages for insert to ea_factory_preview_app
  with check (ea_factory_preview.context_is_valid()
    and organization_id = nullif(current_setting('ea_factory_preview.organization_id', true), '')
    and exists (
      select 1 from ea_factory_preview.memberships m
      where m.organization_id = website_pages.organization_id
        and m.actor_email = nullif(current_setting('ea_factory_preview.actor_email', true), '')
        and m.status = 'active' and m.role in ('staff', 'manager', 'admin', 'owner')
    ));

create policy factory_preview_website_page_update
  on ea_factory_preview.website_pages for update to ea_factory_preview_app
  using (ea_factory_preview.context_is_valid()
    and organization_id = nullif(current_setting('ea_factory_preview.organization_id', true), '')
    and exists (
      select 1 from ea_factory_preview.memberships m
      where m.organization_id = website_pages.organization_id
        and m.actor_email = nullif(current_setting('ea_factory_preview.actor_email', true), '')
        and m.status = 'active' and m.role in ('staff', 'manager', 'admin', 'owner')
    ))
  with check (ea_factory_preview.context_is_valid()
    and organization_id = nullif(current_setting('ea_factory_preview.organization_id', true), '')
    and exists (
      select 1 from ea_factory_preview.memberships m
      where m.organization_id = website_pages.organization_id
        and m.actor_email = nullif(current_setting('ea_factory_preview.actor_email', true), '')
        and m.status = 'active' and m.role in ('staff', 'manager', 'admin', 'owner')
    ));

create function ea_factory_preview.authorize_website_page_write()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, ea_factory_preview
as $factory_website_authorize$
declare
  v_org text := nullif(current_setting('ea_factory_preview.organization_id', true), '');
  v_actor text := nullif(current_setting('ea_factory_preview.actor_email', true), '');
  v_role text;
  v_project_status text;
  v_project_slug text;
  v_overall text;
begin
  if not ea_factory_preview.context_is_valid() or v_org is distinct from new.organization_id then
    raise exception using errcode = '42501', message = 'Valid signed Preview context for this organization is required';
  end if;

  select role into v_role from ea_factory_preview.memberships
    where organization_id = new.organization_id and actor_email = v_actor and status = 'active';
  if v_role is null or v_role not in ('staff', 'manager', 'admin', 'owner') then
    raise exception using errcode = '42501', message = 'Staff membership is required to publish a Preview website';
  end if;

  select status, portal_slug into v_project_status, v_project_slug
    from ea_factory_preview.projects
    where organization_id = new.organization_id and project_id = new.project_id
    for update;
  if v_project_status is distinct from 'ACTIVE' then
    raise exception using errcode = '42501', message = 'An active Preview project is required to publish a website';
  end if;
  if v_project_slug is distinct from new.portal_slug then
    raise exception using errcode = '42501', message = 'Preview website slug must match the project tenant record';
  end if;
  if new.page_id is distinct from ('exp-home-' || new.portal_slug) then
    raise exception using errcode = '42501', message = 'Preview website page ID must be derived from its project';
  end if;

  v_overall := new.puck_data #>> '{root,props,experienceDirectorReview,scores,overall}';
  if new.status is distinct from 'published'
     or new.title is distinct from 'Home'
     or new.puck_data #>> '{root,props,experienceDirectorReview,approvalStatus}' is distinct from 'Approved'
     or v_overall is null
     or (case
       when v_overall ~ '^[0-9]+([.][0-9]+)?$' then v_overall::numeric < 80
       else true
     end) then
    raise exception using errcode = '42501', message = 'Experience Director approval is required before Preview site persistence';
  end if;

  new.published_at := statement_timestamp();
  new.updated_at := statement_timestamp();
  return new;
end;
$factory_website_authorize$;

create trigger factory_preview_authorize_website_page_write
  before insert or update on ea_factory_preview.website_pages
  for each row execute function ea_factory_preview.authorize_website_page_write();

-- This narrowly scoped function is the only unauthenticated-context read path.
-- It returns published content only, never the tenant or Factory project IDs.
create function ea_factory_preview.read_published_website_site(p_portal_slug text)
returns table (
  page_id text,
  portal_slug text,
  title text,
  status text,
  puck_data jsonb,
  published_at timestamptz,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = pg_catalog, ea_factory_preview
as $factory_public_site$
  select p.page_id, p.portal_slug, p.title, p.status,
    jsonb_set(
      p.puck_data,
      '{root,props}',
      jsonb_strip_nulls(jsonb_build_object(
        'title', p.puck_data #> '{root,props,title}',
        'themeId', p.puck_data #> '{root,props,themeId}',
        'primaryColor', p.puck_data #> '{root,props,primaryColor}',
        'accentColor', p.puck_data #> '{root,props,accentColor}'
      )),
      true
    ),
    p.published_at, p.updated_at
  from ea_factory_preview.website_pages p
  where p.portal_slug = p_portal_slug and p.status = 'published'
  limit 1
$factory_public_site$;

revoke all on ea_factory_preview.website_pages from public, anon, authenticated, service_role;
grant select, insert, update on ea_factory_preview.website_pages to ea_factory_preview_app;
revoke all on function ea_factory_preview.authorize_website_page_write() from public, anon, authenticated, service_role, ea_factory_preview_app, ea_factory_preview_runtime;
revoke all on function ea_factory_preview.read_published_website_site(text) from public, anon, authenticated, service_role;
grant execute on function ea_factory_preview.read_published_website_site(text) to ea_factory_preview_app;

commit;
