# Tasks: EA Final Launch Recovery

## Preparation

- [x] T001 Confirm source of truth, branch, remote repair, and preserved worktree changes.
- [x] T002 Capture constitution, tenant/security, approval, and Preview-only invariants.
- [x] T003 Define rollback and hosted verification requirements.

## Implementation

- [x] T010 Implement tenant-scoped durable EACP launch persistence in isolated Preview storage.
- [x] T011 Connect Factory publish and website/portal read/write paths to isolated persistence.
- [x] T012 Preserve authentication, tenant authorization, Experience Director quality and approval gates.
- [x] T013 Verify two synthetic tenants through intake, delivery, maintenance, and interrupted-worker recovery in local synthetic development.
- [ ] T014 Run relevant regression, security, tenant isolation, lint, type, and build checks.

Local evidence: 31 focused EACP/Preview/website/delivery tests passed; the two-tenant synthetic recovery workflow and tenant-safety suite passed; production build completed; changed-file ESLint and TypeScript checks found no errors. Repository-wide lint and TypeScript checks still report pre-existing errors outside the changed files, so T014 remains open.

## Preview verification

- [ ] T020 Confirm protected Preview deployment source matches the implementation commit.
- [ ] T021 Verify both tenant flows, public website, client portal, state persistence, and recovery.
- [ ] T022 Verify cross-tenant denial, Director approval enforcement, and absence of Production/client-data writes.
- [ ] T023 Record route, visual/mobile, deployment, and acceptance evidence.

## Convergence and completion

- [x] T030 Repair and re-verify safe local acceptance failures.
- [ ] T040 Commit and push only verified implementation files to the authoritative branch.
- [ ] T041 Mark VERIFIED/DONE only after protected Preview evidence passes; otherwise report BLOCKED with the exact next action.

## December 5 release checkpoint

- Green — The reconciliation branch passed 34 focused Factory, Chassis, and Preview delivery tests, 27 EA Connect request and repository assertions, and the tenant release safety gate. The EA Connect checks use synthetic storage. Preserve the exact hosted owner acceptance requirement.
- Green — A fresh local Next.js build completed. The server function size gate passed and the crawler trace gate found no prohibited dependencies across 716 traces. Vercel reported that its Ignored Build Step canceled the push of `068e7aa8`.
- Yellow — Regenerated canonical Next.js route types before running the standalone compiler. Corrected the original set of 14 reported diagnostics on the reconciliation branch. The full compiler reported 376 diagnostics after those fixes, chiefly in scripts and libraries. The build also retains the launch-status Turbopack tracing warning. The EA Production Gate stopped because its manifest lacks an eligible Preview URL. Release acceptance requires a clean compiler run, a passing regression suite, and an eligible final Preview manifest. Keep the Production deployment guard. Revert the reconciliation commit if its scoped checks regress.
- Red — The Bonfire regression suite lacks the persistence mock needed to load the current ledger. Temporarily supplying that mock exposed the underlying mismatch: the ledger directly writes a parallel payment record while the contract requires configured Billing offer validation, the canonical payment record, and consistent replay. Confirm the approved TB3 offer configuration and existing receipt compatibility before changing the ingestion path.
- Red — PR #632 at `a9cb0436` requires independent review. The public Amanda CI check fails against its live hostname. A direct read of the Classes route returned 404. The hosted workload verifier still needs a protected workflow and verified Preview edge and application trust. Existing tenant identities and human approvals remain required.
- Red — Alpha project `proj-syn-1796423140129-7xoero` has no confirmed delivery or maintenance receipt. Beta has no confirmed project. Hosted acceptance needs authorized synthetic admin and client sessions for both tenants and an admitted EA Connect staff session for owner acceptance.
- Yellow — Backup deduplication passed local tests and historical receipt replay. The operations repository returned no scheduled runs at the deduplication merge SHA `3a58a8a6b9240e156cf1c30f90bc5c3694290b02` at readback. Hosted proof requires a natural scheduled run that links an eligible encrypted archive receipt and skips its own archive write.
- Red — Snapshot `2460137923` needs a matching logical artifact for an egress-isolated restore or provider confirmation that the exact snapshot can start safely under containment. Preserve the existing Disaster Recovery project. Compare the private delivery state table and RPC signatures, RLS, grants, and artifact digests after an isolated restore.

Release decision remains HOLD. Keep all hosted approvals intact. Resume from `work/ea-final-release-reconcile-20261205`, PR #632, and the existing recovery and hosted acceptance evidence under `artifacts/ea-factory-preview-candidate-20261128/`. Run the EA Production Gate only against eligible evidence for the exact release revision.
