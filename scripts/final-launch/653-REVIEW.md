# Issue 653 | Independent review, no execution

Use Node 24 at the repository root. No signer, enrollment or operational credit is included. The files named decision are optional, detached code-review decisions. They cannot be used as scopes. Verify the commit and SHA-256 manifest independently. If accepted, sign the exact applicable decision bytes with the existing independently controlled Ed25519 key and return the detached signature and reviewer identity via the approved channel. A rejection should identify the decision digest and reasons separately. Never send a private key, credentials, session storage or MFA code.

## Noncommercial first

The attached release and build JSON identify the existing protected PR 667 Preview only. Compare them to GitHub, Vercel and the protected build-info response independently. The historical runner release is unchanged. Use the noncommercial matrix to select a pending module and tenant. Fill only the selected input from the actual disposable install. Use the action and readback names in the matrix. Include controls for invalid, deny, recover, cleanup and absent. Each needs steps. Bind write clicks to their exact signed response paths. Bind readback fields to actual selectors including id and marker. Never insert expected results as observations. See scripts/final-launch/RUN6-AUTHORIZATION.md for field syntax and permissions, not historical release coordinates.

Record the fixture SHA-256, isolated sink, backup, restore and cleanup plan, administrator-approved write paths, expiry, cost ceiling, independent reviewer and operator. Use a fresh marker for each cell. Verify authorized writer, independent same-tenant reader and opposite-tenant isolated profiles on this hostname with the existing operator. Never transfer historical cookies. No billing, purchase or external dispatch is authorized.

## Commercial separately

The security branch is a source review candidate. It is not an approved payment deployment. Keep the existing ea/dual-launch-integration-20261215 branch restriction. Require independent integration review, an exact protected integration successor containing the reviewed security source, and approved disposable database migration after the existing Run 6 schema. Withhold the candidate on failure. To withdraw, stop the operator, revoke test access and restore the disposable backup under change control. No production changes.

Confirm the test Stripe account and webhook destination, protection credential rotation, private dispatch and refund scope. Use the existing synthetic MFA enrollment on the authorized host. Choose writer once and reader for the two verification profiles. Record the redacted sessionHash from each identity response and the writer subjectHash. These are separate permissions on the same synthetic tenant account, not separate humans. Use the opposite tenant for foreign. Never paste cookies into the scope. Sign before expiry. Re-enrollment invalidates the applicability of the old session binding. Keep the original portal-owner lane separate.

Provide a fresh release JSON with the same project and delivery hash maps, exact successor commit, tree, origin, deployment and branch plus its independently captured build-info JSON. Never use the noncommercial release for payment. Fill the actual authorized order and synthetic inputs. Amount and approved ceiling are in cents. Checkout is limited to 50–500. The four request hashes are derived by the preparer. The reader must receive 403 for checkout and refund. Stop on any discrepancy.

## Offline tools for both lanes

Work from a private folder for all inputs and outputs. Set EA_RUN6_RELEASE independently from the trusted release record, never from the submitted scope. The Git object for the candidate must be present. Replace the sample file names with the appropriate paths. Use new paths each time.

    node scripts/final-launch/review-scope.mjs prepare release.json build.json input.json scope.json

Review scope.json byte-for-byte before signing. Compare its digest out of band. The independent approver supplies a detached binary Ed25519 signature over those exact UTF-8 bytes using the established signer. Set EA_RUN6_REVIEWER_SHA256 to the separately trusted SHA-256 of the public key in SPKI DER. For payment also set EA_RUN6_APPROVAL_PUBLIC_KEY to the independently pinned public PEM matching the Preview.

    node scripts/final-launch/review-scope.mjs verify release.json build.json scope.json verified.json detached.sig reviewer-public.pem

For noncommercial operations verified.json is a digest receipt only. Use the original bytes, signature and key with run6-operator.mjs --scope scope.json --signature detached.sig --key reviewer-public.pem --out PRIVATE_DIRECTORY for preflight. Do not execute without authorization. For payment verified.json is the existing provider envelope. Keep private. Use only with the approved payment runner and one admitted phase at a time. Neither receipt proves a hosted lifecycle. Evidence review and signing remain separate.
