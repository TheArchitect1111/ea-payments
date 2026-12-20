# Feature Specification: Client-first proposal discovery

Request: EA Operating System issue #32. Scope: protected Preview source, existing portal Discovery and Factory recommendations. Out of scope: Production activation, final proposal send, existing payment/approval behavior. Existing security model, same-origin check, authenticated tenant and replay constraints remain binding.

## Acceptance criteria

- Existing submissions with no new fields remain valid and retain prior behavior.
- Optional priority, impact, baseline, constraints and outcome notes are bounded and persist only within the existing tenant-scoped input.
- Unauthenticated or cross-tenant access is not expanded; prospect payloads cannot set verification or quote permission.
- Factory research is labeled preliminary and does not become final sales evidence.
- On permitted isolated Preview, inspect the form at mobile and desktop widths and use a synthetic record to prove persistence without an external client send.
