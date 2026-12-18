# EA Class Brick: isolated foundation (2026-12-18)

Status: experimental domain core only. Not launch-ready. No existing route, entitlement, database, payment, workflow or production configuration is changed.

## Specification and acceptance
Reuse the existing online-academy-student-portal chassis, training module, guarded portal APIs, Factory learning builder, commerce fulfillment, delivery and report mechanisms. Existing admin Academy is internal onboarding, not the commercial academy. Preserve all existing clients, especially locked Amanda LMS. Separate customer configuration from core. Require active persisted membership, exact tenant and actor scope, authorized course ownership, explicit enrollment, protected learning materials, atomic persistence and replay safety. No payment activation on redirect. No public price or legal publication. Rollback: discard this branch/commit; no migrations are applied.

Native Class Brick is the provisional engine; Moodle remains an optional isolated adapter. Kajabi and Thinkific are commercial benchmarks (vendor plans/API access vary). Frappe Learning AGPL-3.0-or-later and Open edX core AGPL-3.0 require license review before any incorporation; Moodle GPL requires applicable distribution compliance. None is installed or copied. No new subscription authorized. Incremental storage, compute, video and email costs not yet measured.

Sources:
- https://www.kajabi.com/pricing
- https://www.thinkific.com/pricing/
- https://github.com/frappe/lms
- https://moodledev.io/general/license
- https://docs.openedx.org/projects/edx-platform/en/latest/references/docs/README.html

## Implementation plan and tasks
1. Domain core and synthetic tests: draft/publish, instructor ownership, pending enrollment, individual progress, tenant isolation. No runtime adapter yet.
2. Wire trusted EA identity and atomic persisted storage; independently verify parallel writes, recovery and authorization. Do not use a read/write-only store as an atomic transaction.
3. Connect server-verified sandbox commerce events, payment reconciliation, legal versions, booking and free enrollment approval. Add transaction-level uniqueness and fulfillment replay checks.
4. Recover exact approved Academy assets before any public storefront. Add instructor, student and organization experiences using existing chassis. No invented courses, public pricing or legal terms.
5. Add curriculum assets, protected downloads, cohort-scoped reports, assessments, certificate criteria, welcome kits, Amplifi and Factory provisioning. Verify second synthetic tenant.
6. Run existing regression suites plus hosted end-to-end acceptance and EACP review. Production remains locked.

## Verification
Run node scripts/test-class-brick-core.mjs in a checkout. The synthetic suite exercises domain decisions only; it is not proof of hosted auth, persistence, payment, certification or concurrency. No genuine activation method is exposed by this core. In tests only, a fixture represents an active enrollment to test progress behavior.
