# Native Events Brick — Run 2 implementation checkpoint (2026-12-12)

Status: PARTIAL — executable core and ports committed; hosted lifecycle NOT certified.
Baseline: master fd60cbf22f6b3a9d069b08e08331607749ef2540.
Do not merge or publish until the remaining acceptance gates pass.

## Scope and reuse
Keep canonical module ID events, existing Event Hub UI, commerce/payment adapters, notification providers, tenant authorization, reports, and calendar. The new provider-neutral lifecycle is an isolated implementation candidate under lib/events. It does not change existing client flows, Stripe webhooks, production environment or Pretix. No new software service is required by this candidate. No actual customer data is used.

## Implemented
- native-lifecycle.mjs: event/merchant-scoped multi-attendee orders, server-derived prices, capacity/hold/expiration, strict FIFO waitlist, verified matching payment/refund state, cancellation policy gate, command replay protection, deterministic outbox entries, reminder windows and CAS application.
- native-ports.mjs: event-scoped persistence adapter using version-filtered updates, outbox lease/claim/retry/recovery, delivery evidence, stale reminder/offer suppression.
- tests/native-event-lifecycle.test.mjs and tests/native-event-ports.test.mjs: 16 + 12 executable logic/fixture assertions, run via the same JS function bodies before commit. No hosted database, Stripe charge, email or Node CI execution was performed in that verification environment.
- Test command: node --test tests/native-event-lifecycle.test.mjs tests/native-event-ports.test.mjs.

## Required security and persistence boundary
The public endpoint must never accept a payment_verified, refund_verified, refundAuthorized, clock, or worker command from a browser. Authorize tenant/event, derive all pricing and merchant identity server-side, generate stable IDs and obtain payment/refund evidence by signed webhook and provider re-fetch in the correct merchant account. A paid response or Stripe return URL is not payment evidence. Current model supports full refund only; partial refunds and disputes require explicit policy/state support.
Use existing authorized Supabase/Postgres infrastructure, not the current read/write Airtable sequence for capacity. Do not expose the state row, processed command log, or outbox to browser roles. Provision a dedicated event runtime role and schema with RLS/tenant binding modeled on existing People isolation; do not use a shared privileged key as a shortcut. The transport must set profile, authenticated tenant context and Prefer return=representation. The version-filtered PATCH must be a single atomic database update; add a unique cross-event merchant/payment reference constraint via a transactional payment registry before live checkout. This design's bounded event snapshot is suitable only after payload, contention, retention and recovery tests. The snapshot contains attendee PII, including a replay fingerprint; replace raw fingerprint with a canonical cryptographic digest before live use and apply retention limits.

Candidate schema contract (not an applied migration): event_state(tenant_id text, event_id text, version bigint not null, state jsonb not null, primary key(tenant_id,event_id)); constraints require version >= 0 and JSON config identity/version to match the row; dedicated server-only grants, RLS and no anon/authenticated/public access. Provisioning and migration are pending. No database changes made.

## Delivery and recovery
Outbox is at-least-once, not exactly-once delivery. Workers use a stable provider idempotency key derived from tenant/event/job key, reconcile uncertain provider results before retry, and record real receipt evidence. A lease alone cannot prevent duplicate external side effects. Existing notify-dispatch catches email errors; do not use it as proof of delivery. Reuse verified EA email adapter and audit provider idempotency window. For long outages route ambiguous outcomes to exception reconciliation rather than blindly sending. Define refund policy and provider refund idempotency before enabling refunds; payment after hold expiry enters refund review, never silently oversells.

## Remaining Run 2 gates (not Run 3)
1. Select approved isolated Postgres runtime; create migration with dedicated access, provision test tenant, verify simultaneous CAS and independent readback/recovery, cross-tenant denial and payment reference uniqueness.
2. Wire native registration/checkout, signed webhook/provider re-fetch, refund and receipt handlers; ensure tenant admission, merchant settlement account, no live charge in preview, privacy-safe public status links, rate limiting and reservation expiry coordination.
3. Connect existing Event Hub and reminders to native event records; add safe scheduler/worker, email receipt evidence and retry/reconciliation, staff report/read access. Preserve Pretix as optional and untouched.
4. Run committed Node suites, repository regression/build, hosted synthetic event including concurrent requests, webhook replay/reorder, failed/late payment, restart, email delivery/recovery and refund verification. Record exact source and evidence. No public activation.

Run 3 golf profile (team pairing, hole assignments, roster/packet), Run 4 design and Run 5 certification are separate. The event date, merchant, capacity, refund policy and course rules are not production-approved. No subscriptions, deployment promotion or real transactions authorized by this checkpoint.
