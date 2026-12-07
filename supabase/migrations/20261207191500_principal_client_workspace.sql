-- Dedicated synthetic client acceptance data; never modifies projects or deliveries.
create table ea_factory_preview.client_workspace_receipts (
 organization_id text not null,
 project_id text not null,
 actor_email text not null,
 portal_slug text not null,
 records jsonb not null default '{}'::jsonb check(jsonb_typeof(records)='object' and octet_length(records::text)<=16384),
 updated_at timestamptz not null default now(),
 primary key(organization_id,project_id,actor_email),
 foreign key(organization_id,project_id) references ea_factory_preview.projects(organization_id,project_id)
);
alter table ea_factory_preview.client_workspace_receipts enable row level security;
alter table ea_factory_preview.client_workspace_receipts force row level security;
revoke all on ea_factory_preview.client_workspace_receipts from public,anon,authenticated;
grant select,insert,update on ea_factory_preview.client_workspace_receipts to ea_factory_preview_app;
create policy client_workspace_own_receipt on ea_factory_preview.client_workspace_receipts
 for all to ea_factory_preview_app
 using (
 ea_factory_preview.context_is_valid()
 and organization_id=nullif(current_setting('ea_factory_preview.organization_id',true),'')
 and actor_email=nullif(current_setting('ea_factory_preview.actor_email',true),'')
 and exists(select 1 from ea_factory_preview.memberships m where m.organization_id=client_workspace_receipts.organization_id and m.actor_email=client_workspace_receipts.actor_email and m.status='active' and m.role='viewer')
 and exists(select 1 from ea_factory_preview.projects p where p.organization_id=client_workspace_receipts.organization_id and p.project_id=client_workspace_receipts.project_id and p.portal_slug=client_workspace_receipts.portal_slug and p.status='ACTIVE' and p.state_json->'synthetic'='true'::jsonb)
 and ea_factory_preview.read_delivery(organization_id,project_id,portal_slug) is not null
 )
 with check (
 ea_factory_preview.context_is_valid()
 and organization_id=nullif(current_setting('ea_factory_preview.organization_id',true),'')
 and actor_email=nullif(current_setting('ea_factory_preview.actor_email',true),'')
 and exists(select 1 from ea_factory_preview.memberships m where m.organization_id=client_workspace_receipts.organization_id and m.actor_email=client_workspace_receipts.actor_email and m.status='active' and m.role='viewer')
 and exists(select 1 from ea_factory_preview.projects p where p.organization_id=client_workspace_receipts.organization_id and p.project_id=client_workspace_receipts.project_id and p.portal_slug=client_workspace_receipts.portal_slug and p.status='ACTIVE' and p.state_json->'synthetic'='true'::jsonb)
 and ea_factory_preview.read_delivery(organization_id,project_id,portal_slug) is not null
 );