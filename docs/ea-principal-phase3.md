# EA Principal Phase 3 — Quality, Operations and Executive supervision

Base Phase 2 commit: f96fb9b0e4a9d1e5df36aa13167db0d163add510.

## Implemented
- Independent deterministic structural quality evaluator checks draft scope, release boundary, distinct image digests, website structure, canonical Chassis/Brick inventory, requirement coverage and work order dependency sequence. A structural pass never certifies functional, visual or security acceptance.
- Operations checks current scoped project status, audit revision continuity, standard module checkpoints and existing synthetic delivery lifecycle evidence. Backup/restore and scheduler status remain explicitly unverified. No arbitrary URL probes or shared production calls.
- Executive receives typed findings with suggested Principal assignment and next action. Release is held regardless of structural pass until independent acceptance. Assignments are report data, not durable dispatched tasks.
- Two-attempt read recovery only for known transient network/SQL error codes; authorization and unknown errors escalate immediately. No automatic mutation, restore, project resume, entitlement grant or production action.
- Admin-only consistent database snapshot uses existing scoped Preview storage transaction, same project revision and audit records. No database migration.
- GET /api/factory-preview/principal-supervision?projectId=... uses the existing assembly flag and authenticated Preview membership. The mobile assembly UI requests assessment on project selection, assembly completion, reload or manual Recheck. It is not an unattended schedule or persistent monitoring service.

## Architectural decision
The existing shared recovery-monitor and Factory durable-drain cron endpoints explicitly deny synthetic Preview storage. Do not enable them against Preview or import their production target list. They already implement shared monitoring/dry-run recovery and retry/backoff; future integration must be through tenant-safe verified adapters. A dedicated unattended scheduler, restricted service identity, durable assignment dispatch and real repair adapters remain outstanding. No new environment variables or provider calls are required for this Phase 3 assessment; the inherited Phase 2 flags and hosted identity access are still pending. No Production changes.

## Verification
- Eleven new supervision tests executed against fetched committed JavaScript source in an isolated JS harness; all passed.
- One new scoped snapshot regression test passed against fake DB and signing stubs. Not real database/RLS verification.
- Run node --test tests/ea-principal-supervision.test.mjs tests/factory-preview-supabase-store.test.mjs on an authorized runner; verify complete application build and hosted two-tenant smoke tests before certification.
- Phase 3 is partial implementation, not autonomous maintenance certification. Phase 2 functional assembly, authenticated hosted tests, real visual/functional/security QA, durable monitoring/scheduling, backup restoration evidence and authorized repairs remain outstanding before Phase 4.
