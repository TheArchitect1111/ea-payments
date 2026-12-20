# Client's own wording and the protected Preview release hold

Follow-up to EA Operating System issue #32 and EA Payments #668. One optional set of open prompts covers priority/why now, a recent example, impact, current baseline, past attempts, constraints, success and any missing context. Every supplied answer is stored verbatim as client-provided input, never promoted to verified evidence or quote permission. Avoid asking for credentials, third-party private records or other unnecessary sensitive data.

- Portal Intake: new answers require existing same-origin, member/tenant and account email checks. Save only to the durable ledger and compare exact text on readback. Customer/staff views remain in the existing authorized portal. The new text is not included in notifications. Amanda's existing application/intake behavior is unchanged.
- Portal Discovery: shared question wording and schema; records remain in the existing tenant-scoped Discovery store.
- Guided storefront intake: additive to existing sealed draft on its existing authorized branch. No change to offer answers, asset rules, approved proof, AI consent, production activation or branch restrictions. Do not count the storefront draft code as hosted acceptance on this Preview.
- Proposal review pilot: the exact non-production branch denies final admin proposal approval and blocks follow-up/complete/reveal actions before any send or status side effects and refuses the older public assessment route before accepting a payload. This guards the acceptance environment until the authenticated review-record adapter, immutable outbound envelope and existing atomic approval queue can be wired. This is not an independently verified allow path. Production and the distinct CTP site are not part of this rollout.

## Acceptance evidence to collect
Compare the original multiline answers with the exact saved record under an authorized synthetic tenant, confirm another tenant cannot retrieve the record, verify an authenticated approval attempt returns the hold without status/email side effects, and dry-run a valid review only after the trusted sender is connected. Use fixtures and internal sinks only.

Run `node --import tsx --test tests/proposal-discovery-input.test.mts tests/proposal-intake-routes.test.mts`. The route harness invokes existing handlers with controlled data-store and authorization fixtures; it proves denied paths produce no recorded side effects without pretending that a hosted identity or real store was exercised.
