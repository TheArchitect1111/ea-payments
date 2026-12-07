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
