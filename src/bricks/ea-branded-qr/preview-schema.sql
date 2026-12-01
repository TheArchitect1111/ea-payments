-- Preview-only, new isolated table; no production data or shared grants changed.
create table ea_factory_preview.qr_campaigns (
 id uuid primary key default gen_random_uuid(),
 organization_id text not null check (organization_id = 'org_preview_ea-factory-synthetic'),
 owner_email text not null,
 client_name text not null check (length(client_name) between 1 and 80),
 label text not null check (length(label) between 1 and 80),
 destination text not null check (length(destination) between 1 and 512 and destination ~ '^https?://'),
 logo text not null default '' check (length(logo) <= 100000 and (logo='' or logo ~ '^data:image/png;base64,[A-Za-z0-9+/=]+$')),
 active boolean not null default true,
 revision integer not null default 1 check (revision > 0),
 scans bigint not null default 0 check (scans >= 0),
 updated_at timestamptz not null default now()
);
alter table ea_factory_preview.qr_campaigns enable row level security;
alter table ea_factory_preview.qr_campaigns force row level security;
revoke all on ea_factory_preview.qr_campaigns from public, anon, authenticated;
grant select, insert, update on ea_factory_preview.qr_campaigns to ea_factory_preview_app;
create policy qr_campaign_owner on ea_factory_preview.qr_campaigns for all to ea_factory_preview_app
 using (ea_factory_preview.context_is_valid() and organization_id=nullif(current_setting('ea_factory_preview.organization_id',true),'') and owner_email=nullif(current_setting('ea_factory_preview.actor_email',true),'') and exists(select 1 from ea_factory_preview.memberships m where m.organization_id=qr_campaigns.organization_id and m.actor_email=qr_campaigns.owner_email and m.status='active' and m.role in ('staff','manager','admin','owner')))
 with check (ea_factory_preview.context_is_valid() and organization_id=nullif(current_setting('ea_factory_preview.organization_id',true),'') and owner_email=nullif(current_setting('ea_factory_preview.actor_email',true),'') and exists(select 1 from ea_factory_preview.memberships m where m.organization_id=qr_campaigns.organization_id and m.actor_email=qr_campaigns.owner_email and m.status='active' and m.role in ('staff','manager','admin','owner')));
-- Separate NOLOGIN function owner: may read only routing columns and increment scans.
create role ea_qr_preview_redirect nologin nosuperuser nobypassrls nocreatedb nocreaterole noinherit;
grant usage on schema ea_factory_preview to ea_qr_preview_redirect;
grant select(id,destination,active,scans), update(scans) on ea_factory_preview.qr_campaigns to ea_qr_preview_redirect;
create policy qr_redirect_read on ea_factory_preview.qr_campaigns for select to ea_qr_preview_redirect using(active);
create policy qr_redirect_count on ea_factory_preview.qr_campaigns for update to ea_qr_preview_redirect using(active) with check(active);
create function ea_factory_preview.qr_redirect(p_id uuid) returns text
 language sql security definer set search_path=pg_catalog,ea_factory_preview
 as $$ update ea_factory_preview.qr_campaigns set scans=scans+1 where id=p_id and active returning destination $$;
revoke all on function ea_factory_preview.qr_redirect(uuid) from public, anon, authenticated;
grant execute on function ea_factory_preview.qr_redirect(uuid) to ea_factory_preview_app;
grant ea_qr_preview_redirect to postgres;
grant create on schema ea_factory_preview to ea_qr_preview_redirect;
alter function ea_factory_preview.qr_redirect(uuid) owner to ea_qr_preview_redirect;
revoke create on schema ea_factory_preview from ea_qr_preview_redirect;
revoke ea_qr_preview_redirect from postgres;
