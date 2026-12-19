-- Synthetic Preview only. Public projection contains no tenant identity, private drafts or hidden contact fields.
begin;
create table ea_factory_preview.connect_public_cards (
 id uuid primary key references ea_factory_preview.connect_cards(id) on delete cascade,
 name text not null check (length(name) between 1 and 120),
 title text not null,
 organization text not null,
 phone text not null,
 email text not null,
 website text not null
);
alter table ea_factory_preview.connect_public_cards enable row level security;
alter table ea_factory_preview.connect_public_cards force row level security;
revoke all on ea_factory_preview.connect_public_cards from public,anon,authenticated,service_role;
grant select,insert,update,delete on ea_factory_preview.connect_public_cards to ea_factory_preview_app;
create policy connect_public_read on ea_factory_preview.connect_public_cards for select to ea_factory_preview_app using (true);
create policy connect_public_insert on ea_factory_preview.connect_public_cards for insert to ea_factory_preview_app with check (
 exists (select 1 from ea_factory_preview.connect_cards c where c.id=connect_public_cards.id and c.published is not null
 and c.published->>'name'=connect_public_cards.name
 and coalesce(c.published->>'title','')=connect_public_cards.title
 and coalesce(c.published->>'organization','')=connect_public_cards.organization
 and case when c.published->'showPhone'='true'::jsonb then coalesce(c.published->>'phone','') else '' end=connect_public_cards.phone
 and case when c.published->'showEmail'='true'::jsonb then coalesce(c.published->>'email','') else '' end=connect_public_cards.email
 and case when c.published->'showWebsite'='true'::jsonb then coalesce(c.published->>'website','') else '' end=connect_public_cards.website)
);
create policy connect_public_update on ea_factory_preview.connect_public_cards for update to ea_factory_preview_app using (
 exists (select 1 from ea_factory_preview.connect_cards c where c.id=connect_public_cards.id)
) with check (
 exists (select 1 from ea_factory_preview.connect_cards c where c.id=connect_public_cards.id and c.published is not null
 and c.published->>'name'=connect_public_cards.name
 and coalesce(c.published->>'title','')=connect_public_cards.title
 and coalesce(c.published->>'organization','')=connect_public_cards.organization
 and case when c.published->'showPhone'='true'::jsonb then coalesce(c.published->>'phone','') else '' end=connect_public_cards.phone
 and case when c.published->'showEmail'='true'::jsonb then coalesce(c.published->>'email','') else '' end=connect_public_cards.email
 and case when c.published->'showWebsite'='true'::jsonb then coalesce(c.published->>'website','') else '' end=connect_public_cards.website)
);
create policy connect_public_delete on ea_factory_preview.connect_public_cards for delete to ea_factory_preview_app using (
 exists (select 1 from ea_factory_preview.connect_cards c where c.id=connect_public_cards.id)
);
create function ea_factory_preview.sync_connect_public_card() returns trigger
language plpgsql security invoker set search_path=pg_catalog,ea_factory_preview as $$
begin
 if new.published is null then
  delete from ea_factory_preview.connect_public_cards where id=new.id;
 else
  insert into ea_factory_preview.connect_public_cards(id,name,title,organization,phone,email,website)
  values(new.id,new.published->>'name',coalesce(new.published->>'title',''),coalesce(new.published->>'organization',''),
    case when new.published->'showPhone'='true'::jsonb then coalesce(new.published->>'phone','') else '' end,
    case when new.published->'showEmail'='true'::jsonb then coalesce(new.published->>'email','') else '' end,
    case when new.published->'showWebsite'='true'::jsonb then coalesce(new.published->>'website','') else '' end)
  on conflict(id) do update set name=excluded.name,title=excluded.title,organization=excluded.organization,phone=excluded.phone,email=excluded.email,website=excluded.website;
 end if;
 return new;
end $$;
revoke all on function ea_factory_preview.sync_connect_public_card() from public,anon,authenticated,service_role;
grant execute on function ea_factory_preview.sync_connect_public_card() to ea_factory_preview_app;
create trigger connect_public_projection after insert or update on ea_factory_preview.connect_cards for each row execute function ea_factory_preview.sync_connect_public_card();
commit;
