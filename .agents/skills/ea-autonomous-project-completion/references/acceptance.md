# Acceptance standard

Choose gates from the actual work order before building, not after seeing results. Mark a gate inapplicable only with an explicit rationale outside the mandatory list. A mandatory gate cannot be waived by calling it inapplicable. Use independently observed evidence; a source-code flag or a claimed status is not proof of runtime behavior.

Examples of applicable gates:
- Customer journey: intake to usable artifact, rendered preview and correct authorized assets; test the real UI, not just HTTP success.
- Manufacturing: offering-specific functionality and quality; do not count placeholders or a generic draft as finished customer products.
- Persistence: create, readback, replay/idempotency, version conflicts, restart durability and recovery when applicable.
- Security: tenant isolation, least privilege, no secret leakage, negative auth checks, no bypasses.
- Approval: no duplicate records; explicit approval before protected delivery/publication; test rejection and unauthorized access.
- Delivery: approved artifact retrieved and verified, correct recipient/tenant, integrity, delivery receipt or equivalent. A prepared draft does not prove fulfillment.
- Payments: authorized sandbox transaction and verified ledger/reconciliation; live transaction only when explicitly approved and necessary.
- Release: relevant tests, build, candidate identity, hosted verification, rollback readiness, authorized deployment and post-deployment smoke test where in scope.
- Operations: monitoring, failure alerting and recovery where promised by the offering.

## Ledger format
JSON object: `objective`, `candidate`, `verdict` (COMPLETE, NOT COMPLETE or BLOCKED), `required_gates` (nonempty unique string list), and `gates` (list of objects with `id`, `status`, `candidate`, `environment`, `evidence` list of strings). Each PASS must cite observed evidence. A FAIL, UNVERIFIED or BLOCKED must include `reason`; BLOCKED must also include `next_action`. Use one ledger per candidate; carry forward compatible evidence with the compatibility rationale in the evidence entry. Scope-specific completion is not production launch readiness unless the required gates cover production launch readiness.
