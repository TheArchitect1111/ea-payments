# TB3 catalog authority and provider reconciliation — 2026-11-30

## Release decision: HOLD (do not promote PR #629)

Read-only verified sources:

- Current public storefront: https://tb3.online/tarris, "TB3 STORE" 14-piece Coming Soon collection (no checkout).
- Connected Printful store `18945233`, authenticated with existing scoped Vercel Preview integration; GET `/store/products?limit=100&offset=0` reported **14 total**.
- Vercel Preview deployment `dpl_EwtLiEVZF5Y9hgxmNSV8QV3xL`, source branch `release/tb3-independent-blockers-20261130`, sanitized `TB3_PRINTFUL_PROVIDER_AUDIT` build events.

### A. Published storefront (the existing public launch promise)

| # | Published TB3 item | Published retail |
|---|---|---:|
| 1 | TB3 Official Tee — Red | $35 |
| 2 | TB3 Official Tee — White | $35 |
| 3 | TB3 Official Long Sleeve — Red | $45 |
| 4 | TB3 Official Long Sleeve — White | $45 |
| 5 | TB3 Official Cap — White & Red | $30 |
| 6 | TB3 Cap — Red | $30 |
| 7 | TB3 Hoodie — Red | $75 |
| 8 | TB3 Hoodie — White | $75 |
| 9 | TB3 Signature Logo Hoodie — Premium Edition | $85 |
| 10 | TB3 Official Crewneck — Red | $65 |
| 11 | TB3 Collage Signature Tee — Black | $65 |
| 12 | TB3 Collage Signature Hoodie — Black | $75 |
| 13 | TB3 Collage Signature Tee — White | $65 |
| 14 | TB3 Collage Signature Hoodie — White | $75 |

These are the published Coming Soon product descriptions, **not** proof of live Printful sync mappings.

### B. Connected Printful store (authoritative provider evidence, not automatically the approved public lineup)

Store `18945233` lists exactly these 14 sync products, with 82 variants:

1. TB3 Signature Tee — Black; 7 variants
2. TB3 Signature Tee — White; 7
3. TB3 Official Tee — Black; 7
4. TB3 Official Tee — White; 7
5. TB3 Official Hoodie — Black; 6
6. TB3 Official Hoodie — White; 6
7. TB3 Official Crewneck — Black; 6
8. TB3 Signature Collage Hoodie — Black; 6
9. TB3 Signature Collage Hoodie — White; 6
10. TB3 Official Long Sleeve — Black; 6
11. TB3 Official Long Sleeve — White; 6
12. TB3 Official Crewneck — White; 6
13. TB3 Official Joggers — Black; 5
14. TB3 Official Duffel Bag — Black; 1

Exact product and sync variant ID pairs matched 14/14 and 82/82; 81 variants also matched size, color, USD retail and manufacturing-file presence. The duffel's sole provider variant is **White** even though its sync product and local storefront candidate are labeled **Black**. Historical Printful-export metadata (`tb3-product-data.txt`, 2026-10-24) confirms this is **All-Over Print Duffle Bag with a White printable blank** replacing the unavailable Liberty Bags 225; the rear/sides/top/bottom/pocket use a named `duffel-black-panel.png` black print file, and the front has a separate logo print file. I visually inspected the black panel source, which is solid black. This explains the apparent supplier color mismatch **without proving the finished physical bag visual or making it suitable for release**: the historical export explicitly says `visualVerified:false` and the connected Printful sync product has no usable thumbnail. Keep duffel quarantined pending a current approved mockup/visual. Two XS variants are `temporary_out_of_stock` and remain restricted. Printful returned no SKU fields; SKUs are optional where order fulfillment uses verified sync variant IDs.

As of this review, 13 product records in the PR candidate are marked `fulfillmentMappingVerified=true` on the strength of live provider evidence; the duffel remains false. **All 14 remain `coming_soon`**. This mapping verification is for the **alternate provider catalog only**, not authorization to replace the public collection or activate checkout.

### C. Published-to-Printful crosswalk (no substitutions authorized)

| Public product | Current provider match | Status |
|---|---|---|
| Official Tee Red ($35) | No Red product | Needs synced red design and variants |
| Official Tee White ($35) | Official Tee White ($35) | Name/price match; artwork still requires published-mockup approval |
| Official Long Sleeve Red ($45) | No Red product | Needs synced red design and variants |
| Official Long Sleeve White ($45) | Official Long Sleeve White ($45) | Name/price match; artwork still requires published-mockup approval |
| Official Cap White & Red ($30) | No cap product | Needs product, print-ready cap artwork and variants |
| Cap Red ($30) | No cap product | Needs product, print-ready cap artwork and variants |
| Hoodie Red ($75) | No Red hoodie | Needs product or synced red design |
| Hoodie White ($75) | Official Hoodie White ($75) | Name/price match; artwork still requires published-mockup approval |
| Premium Logo Hoodie ($85) | No premium-logo hoodie | Needs product and approved print-ready premium artwork |
| Official Crewneck Red ($65) | No Red crewneck | Needs red color and synced design |
| Collage Signature Tee Black ($65) | No Collage Tee; Signature Tee Black ($50) is different | Must not substitute |
| Collage Signature Hoodie Black ($75) | Signature Collage Hoodie Black ($65) | Artwork/name candidate but retail price conflicts by $10 |
| Collage Signature Tee White ($65) | No Collage Tee; Signature Tee White ($50) is different | Must not substitute |
| Collage Signature Hoodie White ($75) | Signature Collage Hoodie White ($65) | Artwork/name candidate but retail price conflicts by $10 |

**Crosswalk:** three provisional name/price matches; two possible design matches with $10 retail conflicts; nine products without a suitable current provider sync item. No public product is authorized for checkout by this crosswalk alone.

### D. Required to safely complete official storefront mapping

- Treat the published red/white, caps and premium-hoodie assortment as the default intended public catalog until the product owner explicitly approves otherwise.
- The connected Printful store currently contains no additional synced products outside the 14 listed above. Matching the published collection requires creating or reconciling its missing red items, caps, premium hoodie and collateral, with original print-ready artwork, appropriate provider blank variants and explicit price/margin approval. Do not fabricate sync IDs, provider artwork, placements or SKUs.
- Verify each new/reconciled item read-only against Printful before marking the **published** manifest mapping verified.
- Preserve the existing shared Production deployment, hosted storefront, tenant isolation and checkout-off state. Do not create manufacturing orders or charge cards.
- PayPal Live OAuth, merchant/webhook identity, Printful billing/funding, shipping/tax/returns, controlled order and settlement remain separate launch gates.
- TB3 exclusively uses Printful. Bonfire support for other EA tenants remains unaffected.

## Separate Production ledger result

The explicitly approved Supabase Production migration `tb3_paypal_order_states_failed_refunded_20261130` succeeded and was read back: allowed states are `creating`, `created`, `paid`, `hold`, `refunded`, `failed`. TB3 ledger order count remained **0**, and RLS remained enforced.

## Evidence integrity and permitted use

Production merchant credentials are not reproduced. All Printful audits used only provider **GET** endpoints and sanitized build logs under a protected Preview. A green CI/build or a verified alternate Printful mapping **does not** certify the original 14-piece published assortment or authorize replacing it.
