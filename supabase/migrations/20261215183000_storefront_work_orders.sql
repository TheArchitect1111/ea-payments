create schema if not exists ea_storefront;

revoke all on schema ea_storefront from public, anon, authenticated;

create table ea_storefront.work_orders (
    id uuid primary key default gen_random_uuid(),
    organization_id text not null,
    client_id text not null,
    subject text not null,
    email text not null,
    offering text not null,
    engine text not null check (
        engine in ('connect','factory','design-studio','amplifi','resources')
    ),
    inputs jsonb not null,
    request_id uuid not null,
    request_hash text not null,
    status text not null default 'received'
        check (status = 'received'),
    created_at timestamptz not null default now(),
    unique (organization_id,subject,request_id)
);

alter table ea_storefront.work_orders enable row level security;

revoke all on ea_storefront.work_orders
from public, anon, authenticated;

grant usage on schema ea_storefront to ea_legal_runtime;

grant select, insert on ea_storefront.work_orders
to ea_legal_runtime;

create policy storefront_read_own_orders
on ea_storefront.work_orders for select
to ea_legal_runtime using (
    organization_id = current_setting('ea_legal.organization_id',true)
    and client_id = current_setting('ea_legal.client_id',true)
    and subject = current_setting('ea_legal.subject',true)
    and lower(email) = lower(current_setting('ea_legal.email',true))
);

create policy storefront_insert_own_orders
on ea_storefront.work_orders for insert
to ea_legal_runtime with check (
    organization_id = current_setting('ea_legal.organization_id',true)
    and client_id = current_setting('ea_legal.client_id',true)
    and subject = current_setting('ea_legal.subject',true)
    and lower(email) = lower(current_setting('ea_legal.email',true))
);
