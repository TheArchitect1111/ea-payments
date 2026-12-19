# Tasks: Marketing EA Guard and EACP Independent Review

## Preparation
- [x] T001 Confirm candidate and deployment pins from existing release evidence.
- [x] T002 Confirm authenticated EACP launch and approval routes and durable store.
- [x] T003 Preserve the certified candidate and current dirty worktrees.

## Implementation
- [x] T010 Add external trusted reviewer registry parsing and Ed25519 verification.
- [x] T011 Persist candidate binding and reviewer registration in the existing EACP store.
- [x] T012 Enforce verification inside candidate-bound EACP approval mutations.
- [x] T013 Add authenticated reviewer registration and candidate-binding UI.
- [x] T014 Add signed-attestation input and candidate display to approvals UI.

## Verification
- [x] T020 Test valid synthetic signature and all required negative cases.
- [x] T021 Type-check changed routes, services, and UI; repository-wide type checking stops only on missing optional Temporal/Vite packages.
- [x] T022 Inspect diff for candidate, tenancy, and production-safety regressions.
- [ ] T023 Publish an isolated draft implementation PR and verify its required checks.

## External authorization
- [ ] T030 Designate reviewer and provision trusted public key outside source control.
- [ ] T031 Deploy only to protected Preview after governance authorization.
- [ ] T032 Create the actual candidate-bound pending record through the authenticated Preview interface.
- [ ] T033 Obtain independent signed review before approval.
