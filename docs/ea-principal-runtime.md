# EA Principal synthetic runtime and maintenance — 2026-12-07

Base commit: 3d3a8319f0c537ba7241b7569c56e1c855f6596d. Same consolidated activation branch: ea/principal-execution-20261207.

## Implemented
- Restricted synthetic runtime for Dashboard counts, Amplifi internal test drafts, and Update Hub internal test records. These are isolated acceptance adapters, not the existing production Brick implementations or live client entitlements.
- The synthetic workspace requires completed staged execution, current structural QA and audit continuity, active project and matching tenant. Uses the existing admin scope, Preview-only flag, origin guard and revision-guarded persistence.
- Explicit activate, save-draft, save-update and maintain actions. Duplicate IDs replay safely when content matches; conflicting reuse, publishing, and release elevation are denied. Records remain internal drafts. No provider calls.
- Maintenance recomputes derived dashboard totals from intact source records; it is invoked on workspace reopen or by explicit check. Invalid source records trigger review, not destructive repair. No unattended scheduler is enabled.
- Mobile controls are available on the existing Principal review page after hosted activation.

## Verification
Five initial runtime tests passed using committed source in an isolated JS harness. A sixth test covers automatic repair on workspace reopen. The regression runner also includes the existing mock database test extended to exercise persisted runtime operations, replay, reopening and cross-tenant denial. Consult the GitHub workflow run for the final real Node regression verdict.

## Outstanding
Live functional Brick/Chassis provisioning, independent client delivery and security/visual acceptance, scheduled maintenance under a restricted service identity, authorized repairs and restore, and hosted two-tenant verification remain uncompleted. The existing two Preview environment flags are still required; no new flags or dependencies were introduced. Production unchanged. Synthetic runtime success cannot substitute for existing Brick integration or full EA certification.
