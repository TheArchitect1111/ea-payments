# EA Principal Phase 2 — draft planning and standing mandates

Base: Phase 1 commit 97e08aef268661df6563078c2ddc633d520d755c.

## Scope
Versioned, immutable standing mandates for Executive, Factory, Quality, Operations, Growth and Financial. Trigger names are declarative, not active schedules. Only Factory has a draft-planning route; other principals have no runtime execution authority.

The Factory draft compiler requires separate website and portal asset references with SHA-256 digests, explicit business requirements, and canonical module IDs. It adds mandatory chassis modules, deduplicates, generates a dependency-ordered draft work-order list and preserves approval and quality gates. Asset digests are supplied metadata, not verified ownership or actual image analysis. The module requests must currently be supplied explicitly; this is not autonomous visual interpretation.

The older Factory project store reads and writes a shared creative-studio organization (ea-factory). Do not grant Principal dispatch authority through it without proving tenant-safe routing. The new endpoint uses the separately scoped Sandbox Preview project store, existing admin membership resolver, pinned database boundary and project claim. No direct use of the shared store, no publish, no production writes.

## Opt-in route (not activated by this commit)
POST /api/factory-preview/principal-draft?projectId=proj-syn-...
Requires existing authenticated Preview administrator, mapped tenant, same-origin request, active synthetic project, and EA_FACTORY_PRINCIPAL_DRAFT_ENABLED=1 on Preview only. It is disabled by default. Body: websiteDesign and portalDesign (assetId and sha256), businessRequirements (array of nonempty strings), requiredModules (array of canonical IDs). The draft is persisted in dashboard.principalDraft via the existing scoped module state API; identical digest replays are read-only; different drafts require a future review/replacement flow. The route is not wired to the scheduler or to any builder and cannot dispatch work. Do not use real client data or enable until runtime tests pass.

## Validation
Run node --test tests/factory-principal-policy.test.mjs tests/factory-principal-plan.test.mjs.
Run TypeScript checks, existing Preview identity/store/claim suites and hosted authenticated integration tests (two tenants, paused and missing project, replay, disabled flag, and Production denial). Verify no unrelated module mutations. No external framework or paid service added.

## Remaining Phase 2 gates
1. Connect durable, verified asset ownership, approval provenance and image interpretation to the plan; require requirement-to-module evidence and identify unsupported capabilities.
2. Connect reviewed work orders to tenant-safe chassis and brick assembly through existing workers; enforce scoped permissions, retry limits, audit evidence and quality checks.
3. Validate on two real hosted synthetic projects. Do not move to autonomous delivery or enable triggers before these gates pass.

No production promotion, live external integration, provider spending, automatic outreach or financial authorization.


## Completion attempt — 2026-12-07
Implemented the opt-in synthetic assembly route and mobile review page at /factory-preview/principal-assembly?projectId=proj-syn-... . It accepts two uploaded PNG/JPEG images, computes byte hashes and bounded dimension metadata, calls EA's configured vision critic twice, validates structured output against the module registry, maps requirements, and composes a real Puck website draft using the existing EA Layout Composer. The portal review is a visual layout and canonical module manifest, not an activated tenant portal. Unsupported modules and unmapped requirements remain explicit; no integration or visual fidelity is certified. The new admin-only Preview persistence method uses the existing tenant context and project claim, revision check, replay detection and no-overwrite guard. It refuses any claimed release or functional/visual certification. No external publication, entitlement grant or automatic trigger is authorized.

Deployment flags are off by default. For authorized synthetic testing only, scope EA_FACTORY_PRINCIPAL_ASSEMBLY_ENABLED=1 and EA_FACTORY_PRINCIPAL_VISION_ENABLED=1 to the ea/principal-phase2-20261207 Preview branch. Do not change Production or broaden the deployment protection. Existing configured vision provider usage may incur charges; image transfer requires affirmative synthetic-only authorization. Do not send confidential client designs in this certification flow.

Verification evidence:
- 22 earlier policy and plan cases ran in memory from committed source.
- Five new vision tests ran under Node 22.16.0 using byte-identical Git blobs (vision c4aea0586b0acc263e85eb98f3e712cc55a8a1c9; tests d0f8bd790b457d458a4b07abfa39fe049155910f).
- Two new storage regression cases passed against committed logic with fake DB and signing stubs. This is not hosted PostgreSQL or cryptographic verification.
- Vercel Preview at commit c38ea5155c63790cd74b0b3714a9e31a03faa1a2 was READY. Authenticated Vercel transport GET to the new assembly API returned 404 Unavailable (default opt-in guard).
- Vercel environment metadata read returned HTTP 403, so flags were not enabled and actual provider calls, authenticated hosted assembly, client rendering and real module integration were not tested.
- No repository-wide local build/test run was possible in this sandbox (private repository network resolution unavailable). No Production changes.

Certification remains blocked until the branch-only Preview configuration and authorized synthetic administrator access are available. Then run two separate tenant fixtures through image intake, draft composition, reload/replay, denial of cross-tenant access, actual portal module verification, and visual/functional QA. Only then grant further execution authority. The original Phase 2 autonomous manufacturing goal is not complete; a draft factory is not a functioning client system.
