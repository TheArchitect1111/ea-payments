# Work order and checkpoint

Record the work-order ID, owner objective, repository/ref, baseline SHA, candidate SHA, environment, authorized actions, prohibited actions, customer/tenant scope (redact sensitive IDs if not necessary), required acceptance gates, current status, evidence paths/URLs, next action and rollback point. Do not record secrets, tokens, MFA codes or customer private data in logs. Store in the existing authorized project tracking mechanism; use a local file if no durable service is available and identify that limitation. Do not commit local evidence containing private data. Update after meaningful milestones and before handoff.

## Report template
- Verdict: COMPLETE / NOT COMPLETE / BLOCKED (scope-specific)
- Objective and environment; baseline and candidate commit
- Delivered customer outcomes and linked evidence
- Mandatory gates: PASS / FAIL / UNVERIFIED / BLOCKED; exact evidence and relevant environment for each
- Repairs and decisions; regression coverage; deployment/approval/fulfillment status
- Remaining work and external blockers (include what was attempted and why further attempts are unsafe or impossible)
- Next action: one consolidated handoff; if complete, state that no further action is required for this scope
