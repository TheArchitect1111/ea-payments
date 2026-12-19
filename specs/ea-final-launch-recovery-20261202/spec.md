# Feature Specification: EA Final Launch Recovery

**Request:** Complete tenant-isolated Factory Preview persistence, website and portal delivery, recovery, and readiness verification.
**Project/tenant:** Efficiency Architects Factory Preview; synthetic tenants only
**Owner:** Efficiency Architects
**Status:** In progress

## Intent

Deliver two fictional client projects from intake through approved website/client-portal delivery, persistent maintenance, and interrupted-worker recovery using only the isolated Supabase Preview infrastructure.

## Scope

### In scope
- [ ] Persist Factory project and EACP launch state in the isolated, tenant-scoped Preview store.
- [ ] Connect Factory website publishing and published-site reads to isolated persistence without bypassing Experience Director or approval gates.
- [ ] Deliver functional public website and authenticated client portal routes for synthetic projects.
- [ ] Verify two independent fictional tenants, including restart/recovery and cross-tenant denial.
- [ ] Run relevant regression, security, tenancy, build, and Preview deployment checks.

### Out of scope
- [ ] Production deployment, Production data, existing client records, payment/provider actions, new paid infrastructure, or weakening authentication/approval gates.
- [ ] Applying a database migration to a hosted database without separate owner/database approval.

## Source of truth

- User-approved launch recovery request.
- `.specify/memory/constitution.md` and `SECURITY-MODEL.md`.
- Existing isolated Preview contract in `docs/architecture/ea-factory-preview-supabase.md`, `lib/factory-preview-supabase-store.mjs`, and the matching Supabase migration/RLS tests.
- Existing Experience Director, Factory publish-gate, and client portal implementation.

## Protected invariants

- Preview storage is explicitly enabled only in protected Vercel Preview and targets the pinned isolated Supabase project/runtime role.
- Every project, launch, delivery, and portal lookup is scoped to an authenticated active tenant; cross-tenant access is denied.
- No fallback to Production, Airtable, local files, service-role credentials, memory, or AYF private schemas for Preview writes.
- Experience Director quality scoring, approval requirements, admin authorization, tenant membership checks, and same-origin mutation checks remain mandatory.
- No Production deployment or existing client data mutation.
- The worktree's pre-existing uncommitted changes remain preserved and are not swept into the implementation commit.

## Acceptance criteria

1. A Factory project and its EACP launch persist under the authenticated Preview organization and survive process restart; a second tenant cannot read or mutate them.
2. Factory website publishing writes only to isolated Preview persistence and returns success only after brand checks, Experience Director approval, and durable read-back pass.
3. The public website resolves the persisted approved site; the client portal resolves only the matching tenant/project and supports delivery, maintenance, and recovery without exposing another tenant's state.
4. Two fictional tenants complete independent intake-to-delivery flows; interrupted work resumes from persisted state and cross-tenant reads/writes are rejected.
5. Relevant tests, lint/type checks, and build pass without changing Production or client data.
6. A protected Preview deployment matches the intended commit and route/tenant checks pass before calling the launch verified. If required hosted credentials, approvals, or isolated Preview provisioning are unavailable, report the exact blocker and do not claim verification.

## Verification plan

- Repository/build checks: Factory Preview Supabase adapter/migration tests, EACP persistence tests, website publish/portal contract tests, relevant Factory workflow tests, TypeScript/lint/build.
- Route checks: Preview health, synthetic project creation/read/update/lifecycle/recovery, Factory website publish, `/sites/{slug}`, and client portal delivery routes.
- Interaction checks: two distinct synthetic tenants, project state checkpoint, approval, publish, delivery, maintenance, interrupted-worker recovery, and cross-tenant denial.
- Visual/content checks: published page renders required directed content and assets at desktop/mobile sizes; no repeated/missing required imagery.
- Security/tenant checks: authenticated actor and active membership, signed transaction-local context, no Preview fallback, no cross-tenant reads/writes, no Experience Director bypass.

## Rollback condition

Block launch if the isolated database boundary, tenant authorization, approval gate, durable read-back, recovery path, or client-facing route fails. Disable the Preview storage/publish feature flag or revert only the implementation commit; do not modify Production or remove existing Preview/client records. Do not apply a hosted migration until its independent approval and rollback path are confirmed.

## Completion evidence

Record source commit, protected Preview deployment identifier/URL, persisted synthetic tenant/project identifiers, test results, route/interaction evidence, and any unresolved deployment or owner-approval blockers. Source changes or a successful commit alone are not completion.
