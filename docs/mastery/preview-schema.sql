-- Candidate only: apply solely to an explicitly verified, dedicated, empty EA Mastery preview DB.
-- No production migration, no client keys, no SECURITY DEFINER functions.
begin;
create table public.ea_mastery_sessions (
 organization_id text not null check (organization_id ~ '^[a-zA-Z0-9_-]{1,100}$'),
 portal_slug text not null check (portal_slug ~ '^[a-zA-Z0-9_-]{1,100}$'),
 learner_id text not null check (learner_id ~ '^[a-zA-Z0-9_-]{1,100}$'),
 session_id text not null check (session_id ~ '^[a-zA-Z0-9_-]{1,100}$'),
 version integer not null check (version between 0 and 10000),
 state jsonb not null,
 primary key (organization_id,portal_slug,learner_id,session_id),
 check ((state->>'schema') is not distinct from '1'),
 check ((state->>'id') is not distinct from session_id),
 check ((state->'scope'->>'organizationId') is not distinct from organization_id),
 check ((state->'scope'->>'portalSlug') is not distinct from portal_slug),
 check ((state->'scope'->>'learnerId') is not distinct from learner_id),
 check ((state->>'version') is not distinct from version::text),
 check (jsonb_typeof(state->'evidence') is not distinct from 'array'),
 check (jsonb_typeof(state->'receipts') is not distinct from 'array'),
 check (jsonb_array_length(state->'receipts') = version),
 check (jsonb_array_length(state->'evidence') = version),
 check (octet_length(state::text) <= 8000000)
);
alter table public.ea_mastery_sessions enable row level security;
alter table public.ea_mastery_sessions force row level security;
revoke all on public.ea_mastery_sessions from public,anon,authenticated,service_role;
grant select,insert,update on public.ea_mastery_sessions to service_role;
commit;
