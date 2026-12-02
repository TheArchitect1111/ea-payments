# EA Factory certification run — 2026-12-01

Branch: `ea/factory-preview-candidate-20261128` · base commit: `50316ae1`
Release candidate manifest: `artifacts/ea-factory-preview-candidate-20261128/local-release-candidate-20261201.json` (generated artifact, not committed).

No pushes, deployments, Production writes, sensitive client data access, live provider calls, or live payment transactions were performed.

## Outcome vocabulary

| Item | Status |
| --- | --- |
| Source implementation | IMPLEMENTED |
| Local deterministic verification | VERIFIED |
| Local production build (`next build`) | VERIFIED |
| Deployment to a hosted environment | NOT DEPLOYED |
| Production acceptance evidence | NOT VERIFIED |
| Overall | DONE not claimed |

## Workstreams

### 1. Factory project claim (persistent execution controller)

Added the delivery branch's claim primitive, adapted to the current API surface:

- `lib/factory-project-claim.ts` — hosted claim via `ea_factory_claim_project` / `ea_factory_release_project`; local in-process exclusivity; preview runtime through the Sandbox session pooler; fail-closed on Production when claim storage is unconfigured.
- `lib/factory-preview-worker-claim.mjs` — dedicated `ea_factory_preview_app` role, Sandbox CA required, owner-token claim/release.
- `supabase/migrations/016_factory_project_claims.sql` and `supabase/preview/017_factory_preview_project_claims.sql` — 15-minute ownership leases, expiry reclaim, owner-only release.
- `lib/factory-orchestrator.ts` — `runClaimedFactoryOrchestrator`; public `runFactoryOrchestrator` now acquires the claim and returns `null` when another worker owns the project.
- `lib/factory-durable-drain.ts` — claim per due project, re-read and re-validate under the claim, invoke `runClaimedFactoryOrchestrator`.
- `lib/factory-preview-supabase-store.mjs` — additive `factoryPreviewPoolerHost` + pooler-aware `validateFactoryPreviewDatabaseUrl(value, host)`.
- `lib/simplifi-os/supabase.ts` — optional third `configOverride` argument (backwards compatible).

Restart recovery is proven by `tests/factory-project-claim.test.mts` (4 tests): local exclusivity, release after a simulated crash so a restarted worker resumes, preview concurrent-owner denial with owner-only release, and expired ownership reclaim after restart.

### 2. Production retry / recovery

`executeProduction` previously wrote `BUILDING` before dispatch; a thrown exception recorded `FAILED` from `BUILDING`, and the drain's PLANNING-only gate then blocked legitimate retries.

- Removed the pre-dispatch status write so an exception leaves the prior `PLANNING` status, which the durable drain can resume.
- `productionCanRun` now permits a bounded `BUILDING` retry only when the latest production output contains `buildersRun` with `ok:false` for a still-pending buildable work order, and fewer than three production snapshots exist.
- Missing builder evidence (for example the capability-registry mock's `{ phase: 7 }`) fails closed, preventing dispatch loops.

Verified by `tests/factory-production-retry-gate.test.mts` (5 tests) plus factory orchestrator, planning, production, capability-registry, run0, run1, run2 and run4. Run4 decision remains `FACTORY_CORE_MASS_PRODUCTION_READY` with `externalProductionWritesRequiredForCertification:false`.

### 3. Printful exclusivity (TB3) and Bonfire preservation

- `lib/tb3/printful-policy.ts` — TB3 (`recxUohHc16hPk1T3`) resolves exclusively to Printful with store `18945233`; every other tenant resolves to Bonfire. Provider assertions reject both TB3→Bonfire and non-TB3→Printful. TB3 fails closed with `503` when `PRINTFUL_API_KEY` is absent.
- `lib/tb3/printful-transport.ts` — injectable transport, exact bearer/store headers, 30s timeout, redirects disabled, path allow-listing, and rejection of unconfirmed provider responses.
- `lib/tb3/printful-client.ts` — production client bound to the pinned store.
- Legacy `lib/tb3/bonfire-ledger.ts` verified-CSV reconciliation remains intact and now uses canonical `recordVerifiedExternalCommerce`.

Verified by `tests/tb3-printful-policy.test.mts` (10 tests) and `tests/tb3-bonfire.test.mts`. This is provider-contract verification only; no live Printful API call or credential was used.

### 4. All 23 Bricks

`scripts/test-factory-brick-certification.mjs` certifies every canonical `MODULE_IDS` entry (23/23): unique identity, registry definition, display name/title/description, valid access role, route segment, and chassis reachability. It also runs two distinct synthetic projects (`recCertAlpha`, `recCertBravo`) through creation → configuration → approval-gated lifecycle → delivery marker → maintenance → restart recovery, with cross-tenant read/write denial and audit-trail assertions.

### 5. Two synthetic client projects

- Deterministic proof: the 23-brick certification script above (two organizations, full lifecycle, restart, isolation).
- Browser/runtime proof: `scripts/test-factory-synthetic-workflow.mjs` creates two synthetic projects across two tenants, exercises all chassis preview routes, pause/resume, server restart, and cross-tenant denial against a real local Next server.

### 6. Delivery branch reconciliation

The delivery branch (`origin/work/ea-delivery-certification-20261201`) has no common ancestor with this branch and diverges by ~205 files, so it was not merged. The safe, additive pieces were ported and adapted: claim store, preview worker claim, claim RPC migrations, pooler validation, claim wiring, delivery evaluation, preview health, portal login, admin verification, and tenant mapping. Unrelated delivery changes were intentionally not applied.

The recovery branch (`origin/ea/factory-autonomous-recovery-20261201`) differs from this branch by exactly one file, `tests/factory-preview-supabase-store.test.mjs`; that version was reconciled locally and the duplicate `.recovered.test.mjs` was moved out of the test tree.

### 7. Delivery automation, approval verification, and health

- `lib/factory-preview-delivery.mjs` — `evaluateSyntheticPreviewDelivery` requires durable lifecycle state, ISO-parseable module checkpoints, sequential audit revisions equal to the project revision, and approval evidence; it fails closed otherwise.
- `app/api/admin/factory/synthetic-projects/[projectId]/verification/route.ts` — admin approval + delivery verification endpoint; unscoped admins must resolve to exactly one mapped tenant.
- `app/api/health/factory-preview/route.ts` — storage readiness endpoint returning 200 only when the preview store is configured and reachable.
- `lib/factory-preview-portal-login.ts` — preview portal login resolver using the existing RBAC/organization/membership primitives.
- `lib/factory-synthetic-project-access.mjs` — extracted `factoryPreviewTenantMap(env)` and added `resolveFactoryAdminMembership`; existing resolution behavior preserved.
- `app/api/cron/factory-queue/route.ts` — `ok` now also requires `result.errors.length === 0` (previously only dead-lettered counts).

Verified by `tests/factory-preview-delivery.test.mjs` (4 tests) and `tests/factory-claim-migration-compatibility.test.mjs` (4 tests).

### 8. Production build recovery

The local Windows build previously failed during Turbopack page-data worker collection with `spawn UNKNOWN` (errno `-4094`), and once with an `UNKNOWN` read error on `app/layout.tsx`. The source compiled successfully both times; the failure was in the worker/file-handle phase.

- Added an opt-in `EA_FACTORY_BUILD_WORKERS` knob to `next.config.ts` (maps to `experimental.cpus`; default behavior unchanged).
- Removed the stale `.next` output directory before the successful run.
- `EA_FACTORY_BUILD_WORKERS=1 npm run build` completed: compiled successfully, generated 170/170 static pages, and emitted the full route table including `/api/health/factory-preview` and `/api/admin/factory/synthetic-projects/[projectId]/verification`.

A non-fatal Turbopack NFT warning remains (`./next.config.ts` → `./lib/eacp-store.ts` → `./app/api/ea-factory/launch/[id]/approval/route.ts`); it does not block the build.

### 9. Modified-file review

Tracked files modified include claim wiring, production retry gate, preview store, synthetic access, cron, package scripts, `next.config.ts`, `.env.example`, middleware, chassis checkout adapter, and related tests. New source/test/migration files include the claim modules, claim RPC migrations, Printful contract modules, delivery/portal-login/health/verification files, and their tests. No credentials, tokens, or client data were introduced. All new/modified Factory files passed targeted ESLint with zero errors and zero warnings; `next.config.ts` retains its pre-existing `no-explicit-any` diagnostics.

## Verification commands

```bash
EA_FACTORY_BUILD_WORKERS=1 npm run build
npm test
npm run test:factory-project-claim
npm run test:factory-preview-delivery
npm run test:factory-claim-migrations
npm run test:factory-production-retry-gate
npm run test:tb3-printful-policy
npm run test:factory-brick-certification
npm run test:factory-preview-supabase
npm run test:remaining-bricks
npm run test:tb3-bonfire
node scripts/test-factory-orchestrator.mjs
node scripts/test-factory-planning.mjs
node scripts/test-factory-production.mjs
node scripts/test-factory-capability-registry.mjs
node scripts/test-factory-run0-autonomous-completion.mjs
node scripts/test-factory-run1-mass-builders.mjs
node scripts/test-factory-run2-torture-certification.mjs
node scripts/test-factory-run4-final-acceptance.mjs
node scripts/test-recovery-monitoring-contract.mjs
node scripts/test-tenant-safety.mjs
node --import tsx services/ea-execution-controller/test/workflow-contract.test.ts
npx tsc --noEmit
npx eslint <touched files>
```

Results: all listed gates pass. `next build` succeeds (170/170 static pages). `tsc --noEmit` remains at the pre-existing 564-line baseline with zero new diagnostics. Repository-wide lint still has pre-existing failures outside the touched files; targeted lint on the new/modified Factory files is clean.

## Remaining gaps and risks

1. Nothing is deployed; Production verification and DONE are explicitly not claimed.
2. Printful remains contract-only until a real `PRINTFUL_API_KEY` and store account are provisioned and exercised.
3. The Temporal execution controller is source-contract verified, not run against a live cluster. Its durability derives from Temporal event history; the Factory dispatch controller's persistence is the new claim store.
4. Delivery-branch reconciliation is partial by design because the histories are unrelated.
5. On this Windows host the build required a clean `.next` and a single worker (`EA_FACTORY_BUILD_WORKERS=1`); a normal multi-worker build failed in the worker spawn phase with errno `-4094`. The knob is opt-in and does not change default production behavior.
6. The Turbopack NFT warning about `./next.config.ts` tracing the project remains; it is non-fatal and does not block the build.
7. `ea-acceptance-final.log` contains one stale `EXIT CODE: 1` from a mistyped harness path (`scripts/run-with-tsx.mjs`); the affected wire-selected suite was re-run successfully.
