# Implementation Plan: Marketing EA Guard and EACP Independent Review

## Constitution check

- Approved request and existing EACP/EA Guard interfaces identified.
- Candidate commit and Preview deployment are immutable bindings.
- Existing admin authentication and tenant-scoped Preview storage remain in place.
- Rollback is closure of the isolated PR; no deployment is made.
- Verification is limited to new negative tests, affected TypeScript, and PR checks.

## Architecture

Use an external trusted-reviewer public-key registry in environment configuration. The application stores only reviewer identity, key ID, and public-key fingerprint. A reviewer authenticates as themselves, registers against that configured key, signs a canonical statement outside the implementation runtime, and submits the detached signature through the existing EACP approval handler. Candidate metadata and creator identity are stored with the EACP record. The approval mutation itself invokes verification so alternate callers cannot bypass the route check.

## Execution sequence

1. Define the schema and fail-closed verification contract.
2. Add candidate metadata and reusable reviewer registration to the existing EACP store.
3. Require signature verification inside the EACP approval mutation for candidate-bound launches.
4. Extend the existing admin launch and approval interfaces.
5. Run focused synthetic negative and positive tests and changed-code type checking.
6. Push an isolated branch based on the certified Preview candidate and open a draft PR targeting the existing QR-fix candidate branch.
7. Keep deployment and approval pending external reviewer-key provisioning and authorization.

## Risk and rollback

- Primary risk: a future code path could accept unsigned candidate-bound approval; address by placing verification in the EACP mutation function and testing that path.
- Rollback trigger: any negative test fails or required type/build check fails.
- Rollback method: close the draft PR; do not alter the certified candidate or Preview deployment.

## Production proof

No production proof is claimed or sought. The task's acceptance boundary is validated implementation and hosted PR checks, not production deployment.
