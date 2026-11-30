# TB3 Live Launch Gate: Evidence and Outstanding Dependencies

**As of 2026-11-30.** This is a release-control record, not launch authorization.
**Live checkout: DISABLED.** **Certified for live orders: NO.**

## Verified independent evidence
- Source branch: `work/tb3-live-launch-20261130`. Current launch work is isolated from Production.
- GitHub Actions offline workflow run [#4](https://github.com/TheArchitect1111/ea-payments/actions/runs/46490303894): original PayPal simulated checkout, TB3 HQ, chassis, restricted-size tests and Next build passed.
- Printful store `18945233`: read-only provider review retrieved 14 store products and matched 82 sync variants and 82 print-file *references*. Of those, 80 reported available; 2 reported `temporary_out_of_stock`.
- Restricted sizes: TB3 Signature Tee - White XS `5593588484`; TB3 Official Tee - White XS `5593590082`. Both must remain unpurchasable even if their parent products become approved.
- Catalog status remains `coming_soon`; `fulfillmentMappingVerified=false` for all 14 products. No Printful orders or live charges were created by the review.
- The Production PayPal OAuth diagnostic returned HTTP 401 `INVALID_CLIENT_CREDENTIALS`; this was an authenticated request to Live PayPal, not a simulated test.
- Vercel Production project `ea-payments` has a READY deployment; `tb3.online` and `www.tb3.online` are attached to the same production deployment. READY is not proof that live commerce is activated.
- Baseline `npm audit --omit=dev`: 13 findings (5 high; 8 moderate). Generic `npm audit fix` produced no improvement; targeted PostCSS remediation is being evaluated separately. Do not use `npm audit fix --force` on the shared platform without dedicated breakage review.

## Release blockers
- [ ] PayPal merchant owner supplies matching **Live** REST app Client ID and Secret via a private Vercel secret channel; rerun Live OAuth and require HTTP 200.
- [ ] Verify Live PayPal Merchant ID and Webhook ID, signed webhook delivery, replay rejection and refund handling.
- [ ] Confirm Production durable payment ledger migration, DB role, tenant isolation, and restart/idempotency persistence on the hosted deployment.
- [ ] Obtain fulfillment owner approval of print artwork, correct placements, permitted destinations, live shipping and cost quotes, supplier funding method and spending cap.
- [ ] Authorize appropriate destination/customer sales-tax policy; never assume Printful supplier tax is customer tax and never invent zero tax.
- [ ] Explicitly review and approve purchase-ready product/size mappings, excluding restricted variants.
- [ ] Run controlled live payment, receipt, Printful order, refund and fulfillment acceptance with merchant authorization.
- [ ] Complete dependency security assessment/remediation and release gate signoff.
- [ ] Deploy only a reviewed, tested Production candidate after shared-tenant impact review, then validate `tb3.online`, HQ routing and other EA tenants.

## Do not relax these protections
- No Bonfire for TB3; Printful is the sole authorized fulfillment provider.
- No public checkout, Printful draft/order, tax exemption, or live PayPal enablement before the explicit approval gates.
- Never commit, paste into chat, or upload PayPal secrets or the Printful token.
- Never deploy the entire feature branch blindly over the shared Production project.

## Status interpretation
A green offline GitHub Actions result means **offline regression and build verified**; it does not mean **merchant-connected, tax-compliant, fulfillment-funded, live launch certified**.
