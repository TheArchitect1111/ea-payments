# TB3 release evidence and owner decisions (2026-11-30)

Status: **DRAFT / NO LIVE CHECKOUT AUTHORIZATION**. This records explicit decisions and technical findings, not a merchant authorization to process charges.

## Business approvals supplied in conversation
- Artwork approval: user reports **approved**. Verify the approved Printful sync product files/placements, permitted variants, and provider match on release candidate before accepting an order.
- Sales tax treatment approval: user reports **approved**. No concrete taxable jurisdictions, rate, calculation mechanism, nexus determination, shipping-tax policy, or refund requirements were supplied; a financial/compliance technical check is still required. Never substitute a guessed rate or zero tax.
- TB3 booking and partnership inquiry notification inbox: **info@tb3.online**. The application uses this as its approved default and optionally accepts `TB3_BOOKING_NOTIFICATION_EMAIL`. The Vercel environment creation attempt received HTTP 403 (forbidden), so no environment modification can be claimed. Outbound email deliverability remains unverified; if the shared mail transport is unavailable, the persisted lead is still acknowledged, with a server warning.
- No approval has been received to activate checkout, commit a payment, submit Printful orders, or override the shared EA release gate.

## Independent evidence
- Tarris EA organization (Airtable Organizations record ID `recxUohHc16hPk1T3`) is **Active**, portal slug `tarris`. The Memberships table holds an **active viewer** tied to that exact Airtable organization record. No user email is copied to this report.
- Anonymous browsing of `/tarris/future` was redirected to login. This demonstrates denial of anonymous access, not an authenticated HQ acceptance.
- TB3 PayPal ledger exists in connected Supabase `dwygvwnjjaennksddniu`: `public.tb3_paypal_orders` has `tb3_paypal_server_only` policy restricted to `ea_merchant_api` and `tenant_slug='tarris'`. Public/ordinary authenticated roles lack read access; merchant role can read. At verification, **0 orders**. This does not verify that the deployed Vercel PayPal runtime connects to this database.
- In GitHub CI, Node 20.20.2 with **npm 11.21.3** installed the secure lockfile unchanged, returned `npm audit --omit=dev` **0 findings**, and passed the TB3 notification, shared commerce, tenant-safety and Next build: [CI evidence](https://github.com/TheArchitect1111/ea-payments/actions/runs/46503477674). Shared CI workflows updated on this draft branch, not master/Production, to use npm11 before npm ci.
- The scoped release remains a DRAFT PR [#629](https://github.com/TheArchitect1111/ea-payments/pull/629). This is not a live release certification.

## Release blocks remaining
- [ ] Merchant corrects PayPal Live OAuth (prior `INVALID_CLIENT_CREDENTIALS` 401), provides valid Live webhook/merchant identifiers privately and confirms payout authority.
- [ ] Establish **hosted** payment-ledger connectivity/tenant/restart/idempotency and webhook authenticity; Vercel environment read/write APIs currently return **403**.
- [ ] Use an authorized Tarris viewer session to check actual HQ modules/navigation, role boundaries and booking inbox.
- [ ] Confirm owner inbox deliverability with a real approved test email and shared sender configuration; do not count simulated sender tests as delivery.
- [ ] Confirm Printful funding/spending limits and live art/variant/shipping quote consistency.
- [ ] Confirm configured customer tax calculations/refund and shipping taxation match the user's approved policy.
- [ ] Finish shared EA CI gates and an isolated Preview release/rollback review. Do not merge to master while failing unrelated release gates.
- [ ] Approve and run a controlled real payment -> persistence -> signed webhook -> Printful -> refund path before enabling general checkout.

**No live charges, fulfillment orders, secrets disclosed, or Production deployment are authorized by this document.**

## TB3 Printful-only release hardening
- Read-only hosted Preview audit found stale SEO and social metadata referring to **Bonfire** and 12 items, despite the verified 14-product Printful collection with checkout closed. Scoped release `app/tarris/layout.tsx` was updated to accurately describe the planned 14-product Printful collection and Coming Soon status. This remains Preview until release approval.
- Generic `/portal/tarris` TB3 merch panel still offered a Bonfire CSV import and linked to retired Bonfire APIs; it has been converted to an explicitly closed PayPal-ready reporting placeholder. No sales, payments or reports are fabricated.
- TB3-only legacy CSV POST route `/api/bricks/bonfire-csv-import` now responds **HTTP 410** without parsing or persisting records; GET remains **404**. External TB3 Bonfire sales/webhook routes are absent from this release source. Other tenants' Bonfire integrations remain untouched.
- Replaced outdated TB3-only Bonfire-positive regression suite with negative policy checks for no imports, no provider UI, absent legacy webhook/sales endpoints and unaffected shared commerce module. The old positive suite had a failing mock import for `persistTenantInstall`; no security bypass was added to satisfy it.
- The independent development branch remains separate from this scoped draft release. Customer checkout and Printful order creation stay disabled pending Live PayPal and merchant approvals.

## 2026-11-30: Production Vercel credential and access reconciliation

Evidence: owner-authenticated Vercel CLI `vercel env ls production --scope the-architects-projects-cc813778 --project ea-payments` captured **names, targets and types only**; no secrets disclosed. Vercel shows existing Production Secret keys `TB3_PAYPAL_CLIENT_ID`, `TB3_PAYPAL_CLIENT_SECRET`, `TB3_PAYPAL_OAUTH_OPERATOR_TOKEN`, `TB3_PAYPAL_OAUTH_DIAGNOSTIC_ENABLED`, and `PRINTFUL_API_KEY`; Production Config keys `TB3_PAYPAL_ENV`, `TB3_PAYPAL_ENABLED`, `TB3_PAYPAL_ORIGIN`, and `TB3_PRINTFUL_CATALOG_VERIFIED`.

**Critical inventory gap:** `TB3_PAYPAL_MERCHANT_ID` and `TB3_PAYPAL_WEBHOOK_ID` **do not appear in the complete Production variable-name list**. `lib/tb3/paypal-config.ts` requires both before returning a usable PayPal configuration. Existing credentials alone therefore do **not** establish that checkout can operate. Verify environment and merchant account details before setting these values. Do not invent IDs.

**Rejected local test:** `vercel env pull --environment production` substituted `[SENSITIVE]` for 87 Secret variables. An attempted local PayPal Live OAuth test returned 401 with placeholder values: **invalid test, not evidence that Production Live credentials are bad**. Do not repeat, reveal, export or log Production secrets. Vercel's official guidance confirms protected Secrets are not returned by env pull.

**Valid scoped Preview test:** A temporary non-transactional OAuth check using existing credentials explicitly scoped to `codex/tb3-preview-33dd372` ran inside Vercel Preview build `dpl_HroQv8w7qyjZCVRDHcDGM29uXd7W`: PayPal Sandbox returned HTTP 200; PayPal Live returned HTTP 401 for *those Preview credentials*. These are evidently Sandbox credentials and **not** a verdict on the separate Production secrets. Temporary diagnostic wiring and file were removed after the check.

**Production runtime diagnostic:** `POST https://tb3.online/api/tb3/paypal/oauth-diagnostic` without administrator or operator authorization returned `ADMIN_AUTHORIZATION_REQUIRED` HTTP 401, proving access control is enforced rather than PayPal Live failure. The operator token is an opaque Production Secret that is deliberately not revealable. Existing HQ login is inaccessible to the owner; do not require or bypass it. Production OAuth is **NOT VERIFIED**. No new unauthenticated diagnostic or secret downgrade is permitted.

**Source provenance and tenant safety:** Production `ea-payments` is currently READY under deployment `dpl_5p6hfvfCyQ3rBH9E3M9oWFoNeuCM` and serves TB3 plus other tenants. Vercel identifies this as `source: cli`, with **no Git SHA**. The draft 99-file PR #629 must not be merged/promoted solely because its 3 CI jobs passed. Candidate Git-backed Preview `cb6cd765512a8a14c6785b45faf08e8fadce2b64` is READY, but no Production code provenance or merchant test is established. Use a provenance-safe, tenant-isolated production staging and rollback review before promotion.

**What requires merchant input:** A merchant with authority must confirm or provision the proper Live PayPal REST application/merchant and webhook identifiers using secure Vercel settings, and approve any controlled real money test. Do not ask for credentials already stored; do not request them in chat. Printful's 14 products/82 variants have been independently verified, but manufacturing account funding and paid live fulfillment have not.

**Status: LAUNCH READY = NO.** No new live charges, refunds, merchandise orders, webhook integrations or Production deployment occurred in this reconciliation.

## 2026-11-30: TB3 HQ membership reconciliation (read-only)

Verified in the connected EA Airtable **Efficiency Architects - Payments & Clients** base:
- Organizations record `recxUohHc16hPk1T3`: portal slug `tarris`, **Active**.
- The Memberships table, filtered to the exact organization record ID, returns **one** record, role `viewer`, status `active`.
- That active viewer's account is **not** the EA operator login email used in this project's owner correspondence. The organization's `Owner Email` field is not populated in the inspected record.
- This gives concrete evidence of an **identity/membership mismatch** explaining why the EA operator cannot simply log into Tarris HQ. It does **not** prove the viewer lacks access or the complete login flow is broken.
- No account was created, no membership elevated, and no authentication bypass added. Secure resolution requires verifying the intended operator identity/role and connecting it through the ordinary authorized provisioning/sign-in flow; never simply grant arbitrary admin access because an owner says login is broken.

This remains separate from Production PayPal OAuth operator-token authorization. The latter must not be routed through an unverified TB3 HQ session.

## 2026-11-30: Production Config values appear to be encrypted envelopes rather than usable literals

The owner-provided, authenticated `vercel env ls production` output exposes **Config** previews (not Secret values) for the keys `TB3_PAYPAL_ENV`, `TB3_PAYPAL_ENABLED`, `TB3_PAYPAL_ORIGIN`, and `TB3_PRINTFUL_CATALOG_VERIFIED`. All four previews begin `eyJ2IjoidjIiLCJjIj…`; decoding only that already-visible, nonsecret prefix yields `{"v":"v2","c"`. This is the beginning of a **base64 JSON envelope**, not the plain literals expected by the current application. The full Config values were not retrieved, decrypted, or altered.

Code contracts:
- `lib/tb3/paypal-oauth-config.ts` requires `TB3_PAYPAL_ENV === "live"` to even attempt read-only Production OAuth.
- `lib/tb3/paypal-config.ts` requires `TB3_PAYPAL_ENABLED === "true"`, a literal `"live"` mode in Production, and `TB3_PAYPAL_ORIGIN` to parse as a real HTTPS origin.
- `lib/tb3/paypal-runtime.ts` requires `TB3_PRINTFUL_CATALOG_VERIFIED === "true"`, plus funding, tax and ledger release gates.

**Likely Production misconfiguration, high confidence from the visible prefix but not yet confirmed by a live variable-value read.** If these Config variables are actually delivered to the runtime as the same base64 envelope, even valid stored Live Client ID/Secret would fail the application gate before calling PayPal. Never interpret the earlier local OAuth 401 obtained with `[SENSITIVE]` placeholders as a merchant failure.

**Required remediation** when owner-authenticated Production environment-variable write access is available: verify the intended real values in the authorized configuration workflow, restore only the approved literal Config values (not decoded guesswork), preserve Secrets as Secrets, and deploy a provenance-verified/staged TB3 release before retesting the protected Production OAuth diagnostic. Do not reset live secrets, enable checkout, or copy Sandbox keys. The required Merchant ID and Webhook ID, tax-policy, funding, approval and ledger gates remain separate.

Because connected Vercel env-read calls still return 403, **no live variables were modified** as part of this finding.
