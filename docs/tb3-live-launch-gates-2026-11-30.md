# TB3 Live Launch Gate: Evidence and Outstanding Dependencies

**As of 2026-11-30.** This is a release-control record, not launch authorization.
**Live checkout: DISABLED.** **Certified for live orders: NO.**

## Verified independent evidence
- Source branch: `work/tb3-live-launch-20261130`. Current launch work is isolated from Production.
- GitHub Actions offline workflow run [#4](https://github.com/TheArchitect1111/ea-payments/actions/runs/46490303894): original PayPal simulated checkout, TB3 HQ, chassis, restricted-size tests and Next build passed.
- Printful store `18945233`: read-only provider review retrieved 14 store products and matched 82 sync variants and 82 print-file *references*. Of those, 80 reported available; 2 reported `temporary_out_of_stock`.
- Restricted sizes: TB3 Signature Tee - White XS `5593588484`; TB3 Official Tee - White XS `5593590082`. Both must remain unpurchasable even if their parent products become approved.
- Catalog status remains `coming_soon`; `fulfillmentMappingVerified=false` for all 14 products. No Printful orders or live charges were created by the review.
- A Preview credential probe returned HTTP 401 against Live PayPal. The Production diagnostic enforces operator authentication, and Production OAuth remains unverified. See the recovered owner decision record for credential provenance.
- Vercel Production project `ea-payments` has a READY deployment; `tb3.online` and `www.tb3.online` are attached to the same production deployment. READY is not proof that live commerce is activated.
- Dependency security resolved on **isolated development branch**, not Production: baseline `npm audit --omit=dev` 13 findings (5 high, 8 moderate); validated PostCSS update 11 (4 high, 7 moderate); tested combined PostCSS/Zod/minimatch/UUID upgrade **0 findings** (0 high, 0 moderate, 0 low). [Combined evidence](https://github.com/TheArchitect1111/ea-payments/actions/runs/46493764954) and [review PR #628](https://github.com/TheArchitect1111/ea-payments/pull/628). Entire launch branch not yet deployed to Production.
- Shared experience-engine public-copy test has a **pre-existing** failure at `scripts/test-experience-creation-engine.ts:150`, independently confirmed on [unchanged baseline run](https://github.com/TheArchitect1111/ea-payments/actions/runs/46493566890). This is a separate defect and must not be described as passing; combined security workflow allowed only that exact known failure.

## Release blockers
- [ ] Invoke the restricted Production OAuth diagnostic using permitted operator access and require PayPal HTTP 200. Verify the existing credential pair before requesting any replacement.
- [ ] Verify Live PayPal Merchant ID and Webhook ID, signed webhook delivery, replay rejection and refund handling.
- [x] Locate and inspect a TB3 PayPal ledger table in connected Supabase project `dwygvwnjjaennksddniu` (`EA People Production`). The `public.tb3_paypal_orders` table exists, with forced RLS, unique PayPal/capture ID indexes, tenant-only `ea_merchant_api` policy and no public read grants. Zero rows at verification (2026-11-30).
- [ ] Verify Vercel Production is connected to **that** database using the restricted merchant role; test hosted persistence, restart/idempotency and runtime connection. Vercel environment listing currently returns 403.
- [ ] Obtain fulfillment owner approval of print artwork, correct placements, permitted destinations, live shipping and cost quotes, supplier funding method and spending cap.
- [ ] Authorize appropriate destination/customer sales-tax policy; never assume Printful supplier tax is customer tax and never invent zero tax.
- [ ] Explicitly review and approve purchase-ready product/size mappings, excluding restricted variants.
- [ ] Run controlled live payment, receipt, Printful order, refund and fulfillment acceptance with merchant authorization.
- [x] Resolve `npm audit --omit=dev` findings on the TB3 development branch (0 findings, independently tested with full build and 48 TB3 tests).
- [ ] Complete Production-target dependency audit, shared EA compatibility acceptance and explicit release signoff; do not equate branch-only audit with deployed environment.
- [ ] Deploy only a reviewed, tested Production candidate after shared-tenant impact review, then validate `tb3.online`, HQ routing and other EA tenants.

## Do not relax these protections
- No Bonfire for TB3; Printful is the sole authorized fulfillment provider.
- No public checkout, Printful draft/order, tax exemption, or live PayPal enablement before the explicit approval gates.
- Never commit, paste into chat, or upload PayPal secrets or the Printful token.
- Never deploy the entire feature branch blindly over the shared Production project.

## Status interpretation
A green offline GitHub Actions result means **offline regression and build verified**; it does not mean **merchant-connected, tax-compliant, fulfillment-funded, live launch certified**.

## Final verified code and shared-platform audit (2026-11-30)
- [Permanent TB3 Launch Checks](https://github.com/TheArchitect1111/ea-payments/actions/runs/46494522306): SUCCESS. PayPal 35/35, all 48 TB3 checks, tenant safety, Next build, and enforced production-dependency audit all passed.
- `npm audit --omit=dev`: **0 vulnerabilities** on the isolated TB3 development branch. Full `npm audit`: **1 low-severity development-only esbuild finding**, 0 moderate/high/critical. The low finding is specifically [GHSA-g7r4-m6w7-qqqr](https://github.com/advisories/GHSA-g7r4-m6w7-qqqr) for an esbuild development server on Windows; not a direct TB3 hosted checkout finding. Do not claim the full audit is zero.
- [Cross-tenant regression](https://github.com/TheArchitect1111/ea-payments/actions/runs/46494685923): commerce, capture, content, client factory checks passed; Amanda CTA identity assertion failed in `app/amanda-catherine/page.tsx`. **Independently reproduced the identical failure** using exact pre-security source commit `995805d0ab7e8e42719f57885ae696503519df9e` in [baseline run](https://github.com/TheArchitect1111/ea-payments/actions/runs/46494913739). Both Amanda page and wiring test Git blob SHA are unchanged across those revisions. This is a pre-existing issue, not evidence of a new security dependency regression; it remains an open shared-site defect.
- Production's live deployment has **not** been changed by these development-branch GitHub security merges.

## Read-only public Production site audit (2026-11-30)
- `https://tb3.online` and `/tarris` return the public official TB3 site, with official athlete imagery, the merchandising section, headline `WEAR THE VISION`, and explicit `COMING SOON`/checkout-closed copy.
- `/tarris/book` serves the booking/partnership inquiry interface. No real lead was submitted during audit.
- `/hq` and `/tarris/future` require login when unauthenticated; browser check confirmed the latter redirects to `/portal/login` (private HQ not exposed). The authenticated HQ remains unverified without valid member session.
- Read-only desktop/mobile browser checks: [GitHub workflow](https://github.com/TheArchitect1111/ea-payments/actions/workflows/tb3-live-readonly-smoke.yml). Initial run confirmed mobile 390px layout no horizontal overflow, anonymous HQ protection and booking page; product image test was updated to avoid incorrectly assuming heading markup.
- Important: public booking endpoint `app/api/opportunities/create/route.ts` writes an opportunity, registers a booking event, then **logs** `TB3 inquiry email notification queued as log only`. It does not send any external owner notification in that route. Verify dashboard/workflow notifications and approved business email routing before relying on unattended bookings; do not invent recipient details or claim email is delivered.
- `/privacy` and `/terms` currently redirect to EA/Ascension shared legal policies. Owner/legal approval of whether those shared policies are suitable for the TB3 merchandise store and its returns/refunds is still required.
- Public `/portal/login` renders the generic Efficiency Architects sign-in surface. Confirm TB3-specific login branding and authorized member experience in a separate signed-in review.

## Public storefront browser certification and visual review
- [Read-only live browser run #46496550314](https://github.com/TheArchitect1111/ea-payments/actions/runs/46496550314) **3/3 PASS**: 14/14 public product image assets loaded; "Coming Soon" checkout closed; mobile 390px `document.documentElement.scrollWidth=390` with no horizontal overflow; `/tarris/book` inquiry form rendered; unsigned `/tarris/future` navigated to `/portal/login` instead of private content.
- Screenshot artifact: [GitHub action](https://github.com/TheArchitect1111/ea-payments/actions/runs/46496550314). Visual review found desktop merchandise promotional overlay and small two-column mobile product cards; the developer branch has now changed `app/tarris/page.tsx` to single-column cards below 480px for readability. **Not live until an approved Production release**; customer-facing mobile design needs post-deploy comparison.
- Headless browser checks used no login, no real inquiry submission, no checkout, no PayPal API, and no Printful API write.
- Neither the public tests nor the protected HQ redirect prove that an authorized TB3 member can sign in and perform HQ actions. That remains an authenticated hosted acceptance requirement.

## Final authenticated-independent public visual evidence
- [Read-only live browser run](https://github.com/TheArchitect1111/ea-payments/actions/runs/46497115291) **3/3 PASS** after waiting for the intro overlay to dismiss and a mobile merchandise image to load.
- This validates the current deployed public site only; the development branch's 390px one-column merch improvement is not live.
- **Visual review note:** current live phone screenshot shows a prominent `DROP ALERT` promotional graphic overlaying part of the merchandise grid; evaluate placement/contrast/occlusion in release candidate before go-live. This is not a payment blocker but is a storefront UX concern.
- Screenshots are attached to the successful GitHub Actions run as `tb3-live-desktop-mobile-evidence`.

## Production release scope and rollback gate

### December 2 release recovery

- Base evidence is the production deployment at `39f832c19` and the recovered source at `baebebed`. The release integrates both and retains the production-only PayPal operator authorization. Older local booking edits are superseded by the recovered branch. The older ledger client adapter is preserved in its original worktree pending a reproduced type failure.
- Acceptance requires a protected Preview built from the release commit, green storefront and HQ access checks, closed public checkout, isolated ledger and signed webhook regression checks, and shared tenant and dependency checks. Production readiness additionally requires hosted provider identity, approved Printful artwork and costs, merchant ledger connectivity, tax and notification acceptance, and separately authorized live order and refund evidence.
- Preserve existing production routing, private HQ access, and other tenants' provider behavior. If a production release regresses any of them, restore pre-release deployment `dpl_8shpRCoN2bNytGYhpLqTDr6znFti` through the approved process and retain all ledger writes.

### Release continuation from 1e665959

- The Preview chassis endpoint must return the configured TB3 offer amount and a labeled contract model without external effects. Production and other tenant requests must remain closed.
- Collect USD shipping and supplier landed estimates for all 14 products using the existing Printful store credential, two public test destinations, and estimate endpoints only. Review provider failures and contribution before processing fees. Test destinations do not authorize sales or tax rates.
- A hosted ledger pass requires the real merchant login over verified TLS against the named TB3 Supabase instance. Role grants must remain ledger-only, and neither public role may read it. Never rotate a shared credential to provision TB3.
- Tax rules must be explicitly approved for the exact destination, validated before checkout, and calculated in cents. Notification evidence requires a verified capture, safe retry behavior, and provider delivery confirmation. Test fixtures cannot satisfy the hosted gates.
- Tax deployment uses `TB3_PAYPAL_TAX_POLICY_APPROVED` and a `TB3_PAYPAL_TAX_RULES` JSON object keyed by state and ZIP or ZIP+4, with integer `merchandiseRatePpm` and `shippingRatePpm`. Use a five-digit entry only when the approved rate covers the whole ZIP. The legacy no-tax state list requires explicit approval. Unmatched destinations are rejected before shipping or payment.
- Order notices require `TB3_ORDER_NOTIFICATIONS_ENABLED`, `TB3_ORDER_NOTIFICATION_EMAIL`, and the existing Resend sender configuration. Paid-order replays retain per-recipient acceptance. After the idempotency retry window an operator must reconcile pending notices with the provider before resending.
- Stage the exact reviewed source with Vercel's domain assignment disabled and both build and runtime checkout explicitly false. Set `TB3_STAGED_PREFLIGHT=true` only at build time to report sanitized Live OAuth, webhook discovery, TLS ledger, supplier estimates and Resend test-sink status. The preflight never invokes payment creation/capture, fulfillment creation, checkout activation or alias changes.
- Compared `work/tb3-live-launch-20261130` against known prior Production source commit `4c4ef1418c3d395009f3b0a16812bba8a161fa3e`. The diff is **106 changed files** across 77 commits: approximately 93 TB3-scoped or associated assets/tests, and 13 shared/configuration/non-TB3 file paths. This is **not** proof it matches the currently deployed hotfix deployment. Reconcile current Production deployment files before staging a release.
- Shared changes include root `package.json`/`package-lock.json`, two test/build protection scripts, and `scripts/vercel-ignore-work-branches.mjs`. Removed Bonfire import/provision test routes are TB3-specific by implementation; *other tenant Bonfire adapters must remain supported*. Never automatically apply TB3 Printful exclusivity platform-wide.
- Stage a scoped release from verified Production base; preserve approved host/domain rewrites and other clients. Test TB3 host routing, authenticated HQ, Coming Soon, non-TB3 tenants, payment gate, read-only APIs, telemetry, and downgrade/rollback on the **staged** build. Do not promote a 106-file development branch without impact review.
- Rollback requires a known-good READY Production deployment and preserving transaction ledger writes; do not roll back database state or disable provider webhook reconciliation. Promotion and rollback are explicit, separate actions.
