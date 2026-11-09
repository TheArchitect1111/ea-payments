# Tasks: TB3 HQ Login Safety

## Preparation

- [x] T001 Confirm current production commit and relevant TB3/auth source.
- [x] T002 Record protected invariants and target isolation requirements.
- [x] T003 Identify rollback path and nonproduction test boundary.

## Implementation

- [x] T010 Require explicit TB3 Supabase URL outside production.
- [x] T011 Add mocked-fetch URL-selection regression coverage.
- [ ] T012 Run relevant targeted and existing TB3 authorization checks.

## Authentication and persistence certification

- [ ] T020 Verify an authorized nonproduction TB3 test identity and isolated project.
- [ ] T021 Exercise login, session continuity, recovery, logout, and unauthorized denial.
- [ ] T022 Exercise all nine HQ sections and persist/read back a test record in isolation.
- [ ] T023 Confirm no production data, credentials, PayPal, or Printful actions occurred.

## Completion

- [ ] T030 Obtain required project/account access for isolated certification.
- [ ] T031 Run remaining tests without repeating prior PayPal sandbox evidence.
- [ ] T032 Report PASS/FAIL and activation steps; do not deploy without approval.
