# EA Principal Phase 4 — certification rehearsal and release gates

Base: Phase 3 commit c94b605d3d57f40b4a20ecfd25366e1278fc2d47.
Consolidated branch: ea/principal-phase4-20261207 (inherits Phases 1–3).

## Delivered
- Two fictional project/tenant fixtures with distinct requirements and manifests, using committed vision-output parser, plan compiler, independent supervision and inspection policy. Vision output and website block content are simulated: no external AI or live manufacturing is claimed.
- Tests cover wrong tenant/project scope in both directions, mandatory work order edges, unknown work orders, audit interruption, independent project assessment, transient read retry, persistent denial, and production dispatch denial.
- Corrected structural QA to require the exact work-order graph, not merely valid topological order. Missing mapping metadata cannot be treated as empty.
- Single-command Node regression runner: node scripts/verify-ea-principal-certification.mjs. It writes .next/ea-principal-certification/report.json. Test success is not hosted certification.
- Branch-restricted GitHub Actions regression workflow with read-only repository permission, no deployment, no provider credentials and no dependency install. It runs isolated tests on relevant pushes only, one concurrent run, five-minute timeout.

## Evidence
Seven new integrated fixture cases passed using committed JavaScript in an isolated harness. Prior Phase 1–3 counts were 41 logic/mock cases, not a complete runtime suite. Real Node regression run is tracked separately by GitHub Actions. Production is unchanged.

## Required hosted certification sequence (not passed)
1. Enable EA_FACTORY_PRINCIPAL_ASSEMBLY_ENABLED=1 and EA_FACTORY_PRINCIPAL_VISION_ENABLED=1 only for the consolidated Phase 4 Preview branch. Vercel environment configuration was denied HTTP 403 in Phase 2; defer until authorized access is available. Do not enable globally or change Production.
2. Confirm protected Preview authentication for two separately scoped synthetic tenants and the configured vision provider. Obtain permission before sending any real client designs; use fictional test inputs here.
3. Submit two actual website/portal image pairs and business requirements. Verify vision interpretation, persisted draft, actual visual rendering, idempotent replay, distinct manifests, and cross-tenant denial.
4. Complete tenant-safe functional Brick/Chassis provisioning and integration tests, independent security/visual acceptance, and real client delivery. Draft portal layout is not provisioned functionality.
5. Implement and verify durable restricted worker identity, assignment dispatch, recurring monitoring, bounded repair adapters, backup restore and interruption recovery. Read retries and report assignments alone are insufficient.
6. Collect independent evidence for all gates, preserve human release authority, and certify only after all checks pass. Production promotion requires separate explicit authorization.

Verdict: NOT CERTIFIED. No hosted functional assembly, independent visual/security acceptance, unattended maintenance, or real delivery was demonstrated by this rehearsal. No new paid service or framework dependency.
