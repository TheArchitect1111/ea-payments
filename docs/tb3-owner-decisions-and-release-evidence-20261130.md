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
