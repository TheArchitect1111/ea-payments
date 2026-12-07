begin;
create function ea_factory_preview.review_delivery(p_org text,p_project text)
returns jsonb language sql stable security definer set search_path = ''
as $$
select ea_factory_preview.delivery_payload(d)
from ea_factory_preview.deliveries d
join ea_factory_preview.projects p using (organization_id,project_id)
where d.organization_id=p_org and d.project_id=p_project and p.status='ACTIVE'
and ea_factory_preview.context_is_valid()
and p_org=nullif(current_setting('ea_factory_preview.organization_id',true),'')
and exists(select 1 from ea_factory_preview.memberships
where organization_id=p_org and actor_email=nullif(current_setting('ea_factory_preview.actor_email',true),'')
and status='active' and role in ('admin','owner'));
$$;
revoke all on function ea_factory_preview.review_delivery(text,text) from public,anon,authenticated,service_role,ea_factory_preview_runtime;
grant execute on function ea_factory_preview.review_delivery(text,text) to ea_factory_preview_app;
commit;
