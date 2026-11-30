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
