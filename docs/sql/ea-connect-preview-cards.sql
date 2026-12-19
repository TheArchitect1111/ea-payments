-- Preview only. No changes to public schema, legacy client tables or existing roles.
begin;
create table ea_factory_preview.connect_cards (
 id uuid primary key,
 organization_id text not null check (organization_id = 'org_preview_ea-factory-synthetic'),
 owner_email text not null check (owner_email = lower(owner_email)),
 revision integer not null check (revision > 0),
 draft jsonb not null check (jsonb_typeof(draft) = 'object'),
 published jsonb check (published is null or jsonb_typeof(published) = 'object'),
 updated_at timestamptz not null default statement_timestamp(),
 unique (organization_id, owner_email)
);
alter table ea_factory_preview.connect_cards enable row level security;
alter table ea_factory_preview.connect_cards force row level security;
revoke all on ea_factory_preview.connect_cards from public, anon, authenticated, service_role;
grant select, insert, update on ea_factory_preview.connect_cards to ea_factory_preview_app;
create policy connect_cards_owned on ea_factory_preview.connect_cards
 for all to ea_factory_preview_app
 using (
 ea_factory_preview.context_is_valid()
 and organization_id = nullif(current_setting('ea_factory_preview.organization_id',true),'')
 and owner_email = nullif(current_setting('ea_factory_preview.actor_email',true),'')
 and exists (select 1 from ea_factory_preview.memberships m where m.organization_id=connect_cards.organization_id and m.actor_email=connect_cards.owner_email and m.status='active' and m.role in ('staff','manager','admin','owner'))
 )
 with check (
 ea_factory_preview.context_is_valid()
 and organization_id = nullif(current_setting('ea_factory_preview.organization_id',true),'')
 and owner_email = nullif(current_setting('ea_factory_preview.actor_email',true),'')
 and exists (select 1 from ea_factory_preview.memberships m where m.organization_id=connect_cards.organization_id and m.actor_email=connect_cards.owner_email and m.status='active' and m.role in ('staff','manager','admin','owner'))
 );
create function ea_factory_preview.check_connect_card_revision() returns trigger
 language plpgsql security invoker set search_path = pg_catalog, ea_factory_preview
 as $$
 begin
 if tg_op='INSERT' then
 if new.revision<>1 or new.published is not null then raise exception 'New cards must start as private revision 1'; end if;
 else
 if new.id is distinct from old.id or new.organization_id is distinct from old.organization_id or new.owner_email is distinct from old.owner_email or new.revision<>old.revision+1 then raise exception 'Invalid card revision or identity change'; end if;
 end if;
 new.updated_at:=statement_timestamp();
 return new;
 end;
 $$;
revoke all on function ea_factory_preview.check_connect_card_revision() from public, anon, authenticated, service_role;
grant execute on function ea_factory_preview.check_connect_card_revision() to ea_factory_preview_app;
create trigger connect_card_revision before insert or update on ea_factory_preview.connect_cards for each row execute function ea_factory_preview.check_connect_card_revision();
commit;
