# TB3 official catalog and live Printful reconciliation | 2026-11-30

## Decision: the approved Printful collection is authoritative

The previous document incorrectly treated the older red-and-white public Coming Soon assortment, which originated before the Bonfire/Fourthwall retirement, as the final approved Printful catalog. **That is incorrect.** The approved TB3 merchandise setup (October 25, 2026) is the **14-product, 82-variant catalog in Printful store 18945233**, 10 core plus 4 signature products, Printful only. The previous public assortment is historical and must not be recreated as new Printful products without a separate product decision.

The original approved Printful asset branch `assets/tb3-printful-20261024` contains `public/tb3/merch/manifest.json` and 14 corresponding mockups. All 14 mockup image blobs were recovered to this TB3 release branch using a single fast-forward Git commit. The public `/tarris` storefront was restored to the provider-approved manifest and all items remain **Coming Soon**, with checkout locked.

## Printful provider-backed audit

The existing Vercel Preview credential successfully authenticated with Printful store **18945233**. Read-only GET `/store/products?limit=100&offset=0` returned **14 total products**. Read-only GET of all 14 product details reconciled **82/82 sync variant IDs and catalog variant IDs**, product names, USD retail prices, size, manufacturing file placements, and inventory restrictions.

- 14/14 original approved Printful products map to the live store; 82/82 variants match.
- The two temporary out-of-stock White XS variants remain explicitly blocked.
- Printful v1 returns null SKU for the sync variants. A SKU is optional when fulfillment uses the verified Printful sync variant ID.
- The **TB3 Official Duffel Bag - Black** uses Printful's **All-Over Print Duffle Bag (White / One size)** printable substrate, with `duffel-black-panel.png` on the back/sides/top/bottom/pocket and distinct front artwork. This explains the `White` variant value while preserving the black finished design. Its 14th mapping is accepted only by an exact ID/product/placement contract; arbitrary White-for-Black substitutions are prohibited.
- The original duffel mockup was visually inspected and depicts a black bag with the TB3 art, but independent approval of a physical production sample is not evidenced. **Provider mapping verified does not mean finished-product quality approved.**
- All 14 products are now marked `fulfillmentMappingVerified: true` in the draft manifest, and **all 14 remain `status: "coming_soon"`**. Zero products are purchase-ready. The public site currently in Production was not changed.

## Current Printful base-cost estimates (read-only Preview API, 2026-11-30)

The existing Printful credential queried catalog base prices for all **82/82** variants across six underlying blank product types. Provider calculations returned **zero negative retail-minus-base-cost spreads**. These amounts are only a floor on production charges; **do not interpret them as certified margins or profit**. Additional print placements, account discounts, shipping, tax, payment-processing fees, and refunds are excluded.

| Approved product | Retail (USD) | Highest variant base cost (USD) | Smallest retail-minus-base spread (USD) |
|---|---:|---:|---:|
| Signature Tee — Black | 50.00 | 15.92 | 34.08 |
| Signature Tee — White | 50.00 | 15.92 | 34.08 |
| Official Tee — Black | 35.00 | 15.92 | 19.08 |
| Official Tee — White | 35.00 | 15.92 | 19.08 |
| Official Hoodie — Black | 75.00 | 26.63 | 48.37 |
| Official Hoodie — White | 75.00 | 26.63 | 48.37 |
| Official Crewneck — Black | 65.00 | 23.17 | 41.83 |
| Signature Collage Hoodie — Black | 65.00 | 26.63 | 38.37 |
| Signature Collage Hoodie — White | 65.00 | 26.63 | 38.37 |
| Official Long Sleeve — Black | 45.00 | 20.66 | 24.34 |
| Official Long Sleeve — White | 45.00 | 20.66 | 24.34 |
| Official Crewneck — White | 65.00 | 23.17 | 41.83 |
| Official Joggers — Black | 60.00 | 25.00 | 35.00 |
| Official Duffel Bag — Black AOP | 110.00 | 66.29 | 43.71 |

Printful's shipping rate docs explicitly warn that dynamic carrier and fulfillment rates change rapidly and should be requested immediately before order placement, using actual recipient details. A location-free estimate is not a valid final shipping-rate certification.

## PayPal credential isolation check

A **non-transactional**, no-secret-printing PayPal OAuth diagnostic ran in the protected Preview build. It confirmed `TB3_PAYPAL_CLIENT_ID` and `TB3_PAYPAL_CLIENT_SECRET` are **both unavailable to that Preview branch**, and `TB3_PAYPAL_ENV` is not set there. This is **not** evidence that Production Live credentials are absent or invalid. An authorized **Production-scoped** diagnostic is required; connected Vercel project-env inventory currently returns HTTP 403 to the integration identity. Checkout remains disabled.

## Remaining actual launch gates (not invented catalog gaps)

1. **PayPal Live merchant**: OAuth diagnostic returning HTTP 200, merchant/payout identity, correct signed webhook credentials and event subscriptions, refund and settlement verification.
2. **Commercial settings**: Printful billing/funding, accurate production costs and margins, live shipping rates, tax, returns and cancellation disclosures.
3. **Physical/design acceptance**: Printful product image/print-file placements and final artwork quality, including the duffel mockup/sample, plus merchant signoff on products/prices.
4. **Order path**: authorized controlled purchase, PayPal capture/ledger reconciliation, signed webhook validation, Printful order acceptance, tracking and refund handling.
5. **Production release safety**: isolated/attributed source, cross-tenant contract tests and explicit checkout activation after successful certification; never replace the shared multi-tenant Production CLI build with the broad draft branch without proving safe provenance.

The Production Supabase constraint migration `tb3_paypal_order_states_failed_refunded_20261130` was explicitly approved and applied: state constraint permits `creating`, `created`, `paid`, `hold`, `failed`, `refunded`; 0 orders, RLS forced. No manufacturing orders, charges, or Production deploy occurred during the Printful checks.

## Evidence

- GitHub approved historical Printful source: `assets/tb3-printful-20261024`.
- Current manifest: `public/tb3/merch/manifest.json`.
- Latest Vercel Preview build logs include `TB3_PRINTFUL_PROVIDER_AUDIT` metadata for all 14 store products and variants.
- Earlier archived export: `tb3-product-data.txt`, dated October 24, 2026. Historical mockups/source artwork used for appearance evidence only, not proof of a paid manufacturing sample.
