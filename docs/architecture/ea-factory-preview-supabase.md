# EA Factory Preview storage draft

This package targets the existing AYF Sandbox Supabase project `yhixbqotpdoxiiosvrrs` but does not apply its migration or read AYF table contents. Production and external providers remain disabled.

## Storage boundary

- Migration: `supabase/migrations/20261128140631_ea_factory_preview.sql`.
- Private schema: `ea_factory_preview`; it is not added to the Data API schemas in `supabase/config.toml`.
- Tables: `memberships`, `projects`, `project_audit`, and owner-only `context_signing_keys`.
- RLS is enabled for membership, project, and audit access. Projects use forced RLS. Membership and audit RLS remains enabled for the non-owner application role; the narrowly scoped migration-owned trigger functions need owner access for membership authorization and atomic audit insertion. The runtime/application role is not a table owner.
- Tenant context is a five-minute-maximum HMAC signature over the organization, actor, expiry, and version. Custom session variables without a valid signature do not establish identity. The runtime role cannot read the signing key.
- Project creation requires active `admin`/`owner` membership. Project state updates require active `staff` or higher membership. Lifecycle changes require `admin`/`owner`. Column grants prevent mutation of project identity fields; revision increments and timestamps are checked/assigned by the database trigger.
- An `AFTER INSERT OR UPDATE` trigger writes the append-only audit event in the same transaction as the project change. The app role cannot directly insert/update/delete audit rows and has no project `DELETE` privilege.
- Existing Factory roles are rejected rather than reused, avoiding inheritance of unknown grants or credentials. New roles are non-superuser and `NOBYPASSRLS`; the runtime login has no password in the migration.
- Preflight verifies the application role has no effective schema or table access to `ayf_client_private`, `ayf_delivery_private`, or `ayf_workflow_private`. The adapter checks both login and application roles on connection. The migration never changes ACLs or objects in AYF-private schemas.
- `extensions.hmac(bytea,bytea,text)` in the non-API `extensions` schema is a prerequisite. The migration fails closed if it is absent rather than installing a database-wide extension.
- The existing local SQLite adapter is unchanged. The Preview adapter has no SQLite, Airtable, service-role, or memory fallback.

## Required Preview configuration

Only after migration review and separate database approval, an owner must generate a random secret of at least 32 bytes, store the base64url value as `EA_FACTORY_PREVIEW_CONTEXT_SECRET` in the Vercel Preview secret manager, and provision the decoded bytes into `context_signing_keys` through a secure database-admin channel. The same value must not be committed, logged, or placed in the migration. The owner must also provision a unique password for the dedicated runtime database role and store its URL only in the Vercel Preview environment.

Seed only synthetic `org_preview_*` memberships after authentication and tenant roles are reviewed. Do not copy Production or AYF application credentials. Keep payment, credit, provider, and notification environment values absent.

Current EA API routes still have their loopback-only gate and use the existing EA session/membership layer. Preview routes remain disabled until the route auth/session boundary is reviewed to ensure it does not consult Production or AYF-private membership data.

## Validation status

`node --test tests/factory-preview-supabase-store.test.mjs tests/factory-preview-supabase-migration.test.mjs` passes the adapter and static contract tests. The database-level pgTAP suite at `supabase/tests/ea_factory_preview_rls.test.sql` contains 22 RLS, role, isolation, audit-atomicity, and rollback assertions, but has not run. No local PostgreSQL, `psql`, Supabase CLI, Docker, or Podman runtime was available during this review, and no hosted database was changed. This candidate is not yet ready for migration approval/application until a disposable database run passes and SQL parsing is verified.