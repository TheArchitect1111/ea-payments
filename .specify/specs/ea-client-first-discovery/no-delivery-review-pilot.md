# Client-first exact proposal review rehearsal

Authority: EA Operating System issue #32; canonical gate pinned to EA OS PR #33; Platform PR #668. This protected Preview pilot tests reviewer separation, exact source and proposal binding, and durable no-delivery receipt readback. It does not enable proposal release, use another product's signing keys, mark a legacy proposal Approved, change payment, or create a customer message. It is not a substitute for existing EA Guard/EACP or independent production approval.

## Deployment and roles

- Enabled only on branches ea/client-first-proposal-discovery-20261220 and ea/issue-32-narrative, with Vercel Preview and the existing isolated EACP storage enabled. Non-Preview responds 404.
- The repository's existing EACP/Factory Preview authentication, active tenant membership and durable Supabase revision check remain required.
- The platform owner sets EA_CLIENT_FIRST_PILOT_TENANT to the approved synthetic Preview organization ID and EA_CLIENT_FIRST_PILOT_REVIEWER_EMAIL to the distinct existing authorized reviewer account. Keep these settings branch-scoped, never Production. Do not create a new account or use actual client data to get around missing access. Value changes invalidate the previous reviewer for further staging. Only currently assigned reviewers can record the rehearsal.
- On the exact protected deployment, open /admin/ea-factory/proposal-review-pilot. As an existing synthetic tenant preparer, prepare the synthetic case. As the separately authorized existing reviewer for the same tenant, inspect the case, its exact source wording and envelope, complete the checks, and record review. As preparer, reload and stage the no-delivery receipt. Confirm the same receipt on a second read. The only test address belongs to example.invalid; no provider is invoked.
- Verify a different tenant is denied, a missing or altered review cannot stage, and an already-staged attempt is idempotent. If no current synthetic account or tenant is authorized, stop; report only fixture evidence.

## Protection and evidence

The gate reads trusted tenant-scoped state, not request-supplied rendered content, author, recipient, reviewer identity or release permission. Each receipt is bound to both immutable digests, revision, tenant, deployed commit and exact Preview origin; older build states cannot be staged. The stage callback records a rehearsal receipt inside the existing EACP optimistic transaction. There is no publisher or outbound consumer. Production release requires a separately verified immutable commercial record, applicable independent authority, actual publisher integration, governance review and synthetic acceptance before any rollout.
