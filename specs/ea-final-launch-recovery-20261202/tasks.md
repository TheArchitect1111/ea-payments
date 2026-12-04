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
