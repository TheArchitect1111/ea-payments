# EA Connect — Digital Cards extension | Run 1
Date: 2026-11-30. Product designation authorized by EA director. Architecture checkpoint, not implementation or certification.
Audited source: fd60cbf22f6b3a9d069b08e08331607749ef2540.
Canonical module ID: connect. Product name: EA Connect. Extension: Digital Cards. Status: planned, disabled, productionEligible: false. Do not introduce a 24th module, new portable install entry, new account system, or change existing tenant entitlements.

## Source audit
- lib/modules/registry.ts already defines connect (staff, /portal/{slug}/connect), QR/NFC relationship capture.
- app/portal/[slug]/connect/page.tsx uses PortalShell, requirePortalModule, ConnectKitClient, task board and WarmIntroductionBuilder. Preserve existing behavior.
- lib/connect-types.ts has an owner-linked brand profile and connection record, but no personal card or explicit card consent contract. Do not assume ownerUserId alone proves tenant membership.
- lib/connect-qr-render.ts and lib/connect-kit.ts supply QR rendering and kit links; use canonical published card URL and test actual scan quality (SVG caption and quiet zone).
- docs/EA-CONNECT-EXPERIENCE.md and docs/connect-product-readiness.md document profiles, Airtable storage, capture, nurture, email, admin and export. These are historical/source evidence, not fresh provider verification.
- lib/connect-automations.ts attempts email, Pulse and Simplifi capture; task/timeline placeholders return success without performing work. Existing owner fallback notifications and automatic welcome mail must not be adopted for new cards without tenant and consent checks.
- lib/bricks/access.ts contains guarded membership/entitlement checks; verify compatibility with the latest Preview identity/storage contract before reuse.
- docs/BRICK_CHASSIS_TEMPLATE.md mandates registerBrickEvent for tracked registrations, stable IDs, verified payment updates, test isolation and no bypass. Read registrar types before implementation; do not fabricate event values.
- config/module-certification-contract.json requires all ten evidence classes for exact module version. Existing certification cannot certify new behavior.
- Search for vcard returned no indexed results; no implementation verified. Search found demo copy explicitly stating "No digital business card experience" in lib/connect-store.ts. Reconcile only relevant copy after feature works.
- lib/connect-launch-readiness.ts checks storage, email, cron, matrix and backlog; live readiness not executed. Existing matrix score threshold is insufficient for new feature certification.

## Run 2 architecture / decisions
Free: verified account, one personal card, published URL, QR PNG/SVG, save vCard, call/text/email/site actions, mobile-first edit, publish/unpublish. Unlimited sharing of the free card; no compulsory visitor registration. Premium: optional consent-based lead capture, follow-up and approved CRM/calendar integrations, reporting, branding and team management. Pricing not approved; do not charge or set prices. Keep free functionality separate from paid entitlements; never grant paid features from browser state.
Proposed noncolliding routes (confirm actual route inventory before writing): /connect/card/[cardId], /connect/card/[cardId]/contact.vcf, /portal/[slug]/connect/cards. Use existing auth/session, provision free account only through existing verified tenant factory/admission mechanism; no role elevation or cross-tenant defaults. Do not expose legacy capture routes or mutate existing Connect configurations. New personal enrollment must fail closed if factory cannot safely provision.
Data contract (logical, not a migration): cardId opaque, immutable; tenantId, ownerUserId, publicSlug if needed, displayName, title, organization, photo/logo references, public field allowlist (phone/email/site individually opted in), theme, draft/published revisions, status, timestamps. Separate private identity from public DTO. Durable tenant-scoped storage via verified chassis adapter; choose authoritative backend only after checking current working copy and deployed runtime. No browser-only or in-memory persistence presented as success. Lead records link tenant/card, stable submission ID and separate consent record (purpose/channel/text version/time), status and revocation. Do not silently transfer legacy Airtable data or add a second identity system.
Public reads only published allowlisted fields. Unpublished/revoked cards return 404 and no stale cached vCard. vCard escape CR/LF, separators and untrusted URLs; safe filenames, correct content type, test iOS/Android. Validate URLs and media, no arbitrary HTML, rate limits, abuse safeguards, minimal analytics. Owner/editor mutations require explicit authorized membership, tenant scoping and origin/CSRF protections. Separate business and marketing consent; scanning or saving is not opt-in. Follow-ups suppressed without valid consent or after opt-out; tenant-scoped dispatch with durable idempotency and audit, no placeholder success. Keep provider calls disabled unless configured and verified; no real messages in synthetic tests. Use registerBrickEvent for applicable registration/payment tracking; preserve unrelated event contracts. Paid upgrades only via approved EA billing contract and verified provider events; no new checkout until certification. Reuse People, Calendar, Billing, Pulse, Update Hub, Simplifi only when admitted and verified; optional adapters fail closed, not global grants.
No production changes, no live charges or data writes. Rollback: disable new routes/feature by tenant and revert isolated branch, preserve prior Connect behavior and customer data.

## Run 3 evidence gate
1. Route-render: free card, editor, publish/unpublish, QR/vCard and legacy capture.
2. Responsive-ui: mobile/desktop, keyboard, contrast, real scan and iOS/Android contact save.
3. Authorization-tenant-isolation: owner/staff/guest/anonymous, forged tenant/card, cross-tenant reads/writes, CSRF, entitlement denial.
4. Durable-persistence: independent read-back, revisions, retries, concurrency, restart.
5. Dependency-integration-readiness: verified storage/auth; QR; optional CRM/calendar/email and billing synthetic contracts, provider truth.
6. Success-empty-failure-states: invalid fields, revoked card, denied access, unavailable storage/provider, no false success.
7. Observability: redacted audit, dispatch receipts, idempotency, no secret/PII leakage.
8. Rollback-disable: disable new feature while preserving existing Connect; verify public/cache revocation.
9. Business-lifecycle: self-service free enrollment, draft/publish/share/save, optional consent capture and opt-out, paid entitlement with verified webhook only; no test leakage.
10. Immutable-version-fingerprint: exact source, tests, evidence hashes and independent gate; rerun existing Connect, chassis, tenant and production guards.
Run full focused tests, npm test, npm run build, mandatory brick chassis source guard, protected Preview verification with synthetic tenant, then approved production gate. No claim of certification until evidence is complete and independently verified.

## Run 1 disposition
Existing canonical registration confirmed. This file is the durable extension specification on an isolated development branch; no executable module or certificate altered. Runtime audit, current local-only changes, backend and provider reachability not verified. Run 2 may implement on a reconciled isolated baseline; no production promotion until Run 3 passes. Do not merge a new entitlement or edit existing certificate status in Run 1.
