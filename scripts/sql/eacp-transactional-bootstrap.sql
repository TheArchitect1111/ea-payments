-- Run ONLY on a dedicated approved database, as a provisioning operator.
-- Create the LOGIN role ea_eacp_runtime separately with a secure generated password.
-- Do not execute this file against the existing AYF or EA People production projects.
begin;
create schema ea_eacp;
revoke all on schema ea_eacp from public;
create table ea_eacp.store (
  id integer primary key check (id = 1),
  version integer not null check (version >= 0),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and payload ? 'version' and payload->'version' = to_jsonb(version))
);
create table ea_eacp.history (
  version integer primary key check (version >= 0),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and payload ? 'version' and payload->'version' = to_jsonb(version)),
  saved_at timestamptz not null default now()
);
revoke all on all tables in schema ea_eacp from public;
grant usage on schema ea_eacp to ea_eacp_runtime;
grant select, update (version, payload) on ea_eacp.store to ea_eacp_runtime;
grant insert (version, payload), select (version) on ea_eacp.history to ea_eacp_runtime;
-- Operator must seed the exact verified Airtable snapshot into BOTH tables in one transaction.
-- Runtime cannot insert a seed, delete a snapshot, truncate history or change the schema.
commit;
