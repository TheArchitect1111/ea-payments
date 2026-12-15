alter table ea_storefront.work_orders
drop constraint work_orders_status_check;

alter table ea_storefront.work_orders
add constraint work_orders_status_check
check (status in (
    'received',
    'dispatch_pending',
    'dispatched',
    'dispatch_failed'
));

alter table ea_storefront.work_orders
add column dispatch_reference text,
add column dispatch_attempts integer not null default 0,
add column dispatched_at timestamptz,
add column dispatch_updated_at timestamptz;

grant update (
    status,
    dispatch_reference,
    dispatch_attempts,
    dispatched_at,
    dispatch_updated_at
) on ea_storefront.work_orders to ea_legal_runtime;

create policy storefront_update_own_orders
on ea_storefront.work_orders for update
to ea_legal_runtime
using (
    organization_id = current_setting('ea_legal.organization_id',true)
    and client_id = current_setting('ea_legal.client_id',true)
    and subject = current_setting('ea_legal.subject',true)
    and lower(email) = lower(current_setting('ea_legal.email',true))
)
with check (
    organization_id = current_setting('ea_legal.organization_id',true)
    and client_id = current_setting('ea_legal.client_id',true)
    and subject = current_setting('ea_legal.subject',true)
    and lower(email) = lower(current_setting('ea_legal.email',true))
);
