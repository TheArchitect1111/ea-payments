# Issue 653 · Run 6 authorization package

**HOLD.** This is a request for scoped access and independent review. It grants no authority. Continue only outstanding cells of [#653](https://github.com/TheArchitect1111/ea-payments/issues/653). Preserve the [checkpoint](https://github.com/TheArchitect1111/ea-payments/issues/646#issuecomment-7753434928) and [machine readback](https://github.com/TheArchitect1111/ea-payments/actions/runs/49674592332). Never repeat preparation, publication or the 22 retained acceptance renders.

## Proposed amendment — routine sandbox authorization (owner direction, 2026-12-20)

**PENDING INDEPENDENT TECHNICAL ACCEPTANCE AND CONTROL IMPLEMENTATION.** Robert directs that Mia's assignment be limited to website business feedback; do not request a payment-test signature from her. Existing enforcement, signed-scope requirements and HOLD remain effective until a replacement is reviewed, implemented and verified. This amendment is not a scope, signature, runtime grant or release authorization.

### Target operating model

- Reuse existing Stripe test-mode checkout, Playwright, GitHub Actions, and EA evidence tooling. Do not build another payment processor, approval portal or new service.
- Separate test authorization, technical acceptance, business feedback, and production release. Routine approved sandbox runs should use a standing, independently reviewed policy and existing authorized non-personal test executor rather than a new business-reviewer signature for each run. The policy authorizer must be entitled to grant that scope; an executor or implementer cannot grant itself authority. A policy or scope change requires independent review and reauthorization. Do not repurpose Mia's private key, issue a signature on her behalf or rely on her historical key for marketing.
- Restrict eligibility to the exact independently accepted protected Preview and approved disposable synthetic tenant and test account; verify release pins, Stripe test mode (including event livemode=false), independently approved fixture digest, isolated operator/readback/foreign identities, existing MFA and minimum privileges, exact allowlisted actions (checkout/status/private delivery/refund), one $1 USD simulated brand-identity purchase, private sink only, no customer contact, no real charge, no production, expiry and single-use run identifier. Keep test credentials in the existing authorized environment, never in artifacts. Fail closed if any prerequisite is missing.
- Reuse the existing signed-scope verification boundary. Proposed implementation: an existing independently controlled authorization service/workflow may issue a short-lived exact-scope machine authorization under the approved policy, only if its separation of control, trust root, revocation, replay rejection, expiry, immutable scope binding and fail-closed behavior are independently demonstrated. Do not add an unsigned bypass, allow an arbitrary CI job to self-sign, or weaken tenant, release, identity, provider, signature or production checks. If no such existing eligible issuer is available, retain current enforcement and assign the scoped authorization to a qualified existing independent authority instead of Mia.
- Verify only missing commercial evidence: test-mode provider event and signature, settlement/status, exactly-once private fulfillment and receipt, duplicate rejection, reader and cross-tenant denial, refund and entitlement revocation, cleanup and evidence readback. Preserve passing #669 CI and prior receipts; do not imply they prove this hosted run.
- No production changes, new identities, new permissions, plan upgrades, actual charges or public release under this amendment. Independent integration acceptance of #669, exact approved integration successor, disposable migration, provider account/destination and credential rotation, and isolated operator contexts still gate execution. Production release remains separately authorized.

### Acceptance criteria for the amendment

1. Qualified independent reviewer accepts the exact source and policy, including the proposed authorization trust boundary; record decision and scope in existing #653 / EACP governance.
2. Existing authorized sandbox administrator confirms exact policy scope and executor, including private sink and cleanup; use current approved credentials only.
3. Prove the authorized path succeeds and rejects missing/expired/revoked policy, wrong identity/tenant/release/provider, replay, amount/action drift, production and external delivery. Prove executor cannot change its grant or mint authorization outside policy. Preserve all previous negative controls.
4. Only then run the outstanding sandbox lifecycle once and retain primary evidence and independent acceptance. No further Mia payment tasks. Website feedback is separate and does not constitute technical or marketing release approval.

## Frozen scope

| Pin | Value |
|---|---|
| Branch | ea/dual-launch-integration-20261215 |
| Commit | bd6e2475634d2cfb601aab74861d1d621a44d0eb |
| Tree | 1516d79be36d64b76a7e9b83c9863548c078a78e |
| Deployment | dpl_Xpfjxi9mVGEcpTDQvvTq56AxZzPd |
| Preview | https://ea-payments-3p8q5iota-the-architects-projects-cc813778.vercel.app |

Review [PR 654](https://github.com/TheArchitect1111/ea-payments/pull/654) as tooling only. The PR build cannot substitute for this target. Obtain the exact project IDs and SHA-256 values from contractFor('653') in release-target.mjs. The historical 646 contract remains separate.

## One authorization record

| Responsible party | Required confirmation |
|---|---|
| Synthetic test operator | Named non-personal test custodian, approved vault reference, exact host and time window, active tenant and realm grants, enrolled MFA and isolated existing profiles. Record role and expiry only. |
| Sandbox administrator | Name the disposable install and approved fixture IDs, backup and restoration service, outbound sink, allowed write paths, provider test accounts, private dispatch, assets and cost ceiling. Confirm cleanup and non-publication. Authorize test checkout separately or leave payment blocked. |
| Independent reviewer | Confirm the pins, separate operator and reviewer control, approved fixture digest, public key fingerprint from a separate channel, and review window. Inspect primary receipts before signing the existing manifest. Keep private keys outside the runner. |

No personal login, copied state, session creation, privilege changes or production probes. Missing role means defer that operation. The existing Factory client viewer cannot be substituted for portal staff. Portal landing and billing require an already-authorized synthetic tenant owner role. This does not require the project owner's login. Connect, people and Simplifi require at least staff. Action permissions can exceed route permissions. Calendar, content writes, application review and privileged final workflows require staff. Simplifi watch-list uses a separate realm. Confirm admission before attempting it.

## Operator handoff

Set EA_CLOSURE_TARGET=653. EA_OPERATOR_ROOT points to the operator-controlled parent of EA/FactoryPreviewProfiles/<exact hostname>/<alpha|beta>-<client|portal>. EA_READBACK_ROOT must contain a separately enrolled same-tenant portal session. EA_FOREIGN_ROOT selects the opposite tenant. Keep roots, session files and secrets outside evidence. The original client and hosted adapters handle the two viewport widths. Run only pending work.

For one browser cell use Node 24 and the locked Playwright 1.61.0 with Chrome. Run node scripts/final-launch/run6-operator.mjs --scope <approved.json> --signature <detached-binary-signature> --key <trusted-public.pem> --out <private-checkpoint-directory> first. Append --execute only on the admitted operator host. The default verifies the signed scope without opening a browser. Use a stable output root. A started scope remains locked even after failure. Reconcile partial actions and cleanup before approving any retry.

The authorization signature covers the exact UTF-8 scope bytes using Ed25519. It is separate from evidence signing. Include scope "653-disposable-preview", mode "browser" or "action-probe", release from contractFor('653').release, operator, approver, expires (UTC), tenant, module, unique marker starting ea653-, disposable and sinkOnly true, production and externalDelivery false, and writes as the exact approved POST paths. No arbitrary scripts. Supply the synthetic install's accessible controls for the action and observation named in run6-lifecycle.mjs plus invalid, deny, recover, cleanup and absent. Each control has steps with label and value, select or check, or click and optional exact response path. Read fields use selector and optional attr and type json or bytes. Use ready for an independent loaded baseline, confirm for recovery and cleanup, and a real marker-specific resource for denial. Only map fields actually exposed by the install. Missing controls or readback need a provider integration. Never substitute literal expected values for observed fields.

## Sandbox interfaces and stop conditions

- run6-actions.mjs uses application routes for partial probes. Supply admitted Playwright contexts and a disposable store with snapshot, restore and matches. Discovery must deliver only to the isolated sink. Training needs a published synthetic course. Reports require independent seeded document keys. Restrict each probe to an unused fixture. A probe cannot close a lifecycle cell.
- run6-commercial.mjs exports acquisition, commercial, payment and recovery. Bind provider methods to the authorized tenant's real sandbox. For commercial, scope.approved maps each outstanding catalog slug to the digest of its reviewed input. Preserve request IDs. The 20 guided orders use the Preview orders API. QR uses the PNG route with independent decoding. Digital card requires the private card service. Dispatch can trigger asynchronous work. Require private dispatch and cleanup before use.
- Keep checkout disabled unless a separate test-only scope and test provider exist. Require signed event verification, one fulfillment, failed payment denial, full refund and access revocation. Recovery uses a disposable target, backup digest, actual changed state and rollback, delivered alert correlation, both scheduler jobs, maintenance and an existing independently collected production denial receipt. No production request is made.
- The candidate calendar storage upserts by event ID and does not establish overlapping-slot rejection. Require a real booking conflict receipt. The storefront source disables purchasing. A work order never proves payment. If the target lacks these behaviors, record a failed or blocked cell and review a separate candidate. Never carry evidence forward automatically.

## Evidence custody

Retain redacted primary traces in the approved evidence store, segregated by deployment, tenant, module and trace ID. The local phase journal contains digests only. Record provider IDs, timestamps, before and after hashes, independent readback, replay counts, denial, recovery and verified cleanup. Do not attach cookies, credentials, MFA material or storage state. The reviewer checks the 55 cells and 522 requirements in verify-operational-evidence.mjs against original artifacts, signs independently and supplies the public key outside the bundle. Keep production authorization separate. To withdraw the changes, discard the review branch and leave the immutable Preview and historical evidence untouched.
