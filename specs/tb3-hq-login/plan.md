# Implementation Plan: TB3 HQ Login Safety

## Constitution check

- Approved intent: allow Tarris secure access to the existing private HQ.
- Protected invariants: production site and data, credentials, PayPal/Printful safeguards, and tenant isolation.
- Rollback: revert local changes; no deployment is planned.
- Production verification: anonymous HQ/workspace denial only; no writes or account actions.
- Visual checks: not part of the local DB-target repair; all-nine-section browser verification requires an authorized test account.

## Architecture

Preserve EA portal login/session/password-reset/logout and TB3 membership guards. Change only the TB3 Supabase target resolver so nonproduction runtimes require an explicit `TB3_SUPABASE_URL`, while production retains the existing project resolution. Add a mocked-fetch regression test.

## Execution sequence

1. Inspect authentication, role and TB3 server authorization source.
2. Fail closed for nonproduction database target selection.
3. Run the new targeted regression test and existing relevant static auth contract.
4. Verify anonymous production HQ/workspace access remains denied.
5. Defer real account/persistence checks until isolated nonproduction access is verified.

## Risk and rollback

- Primary risk: preview/local functions currently relying on a shared URL will return 503 until a dedicated `TB3_SUPABASE_URL` is configured.
- Rollback trigger: changed production project target or any attempt to access production from nonproduction.
- Rollback method: revert the local helper change; do not change credentials or deployment.

## Production proof

No deployment will be performed. Production route checks are read-only; DONE/VERIFIED status is not claimed.
