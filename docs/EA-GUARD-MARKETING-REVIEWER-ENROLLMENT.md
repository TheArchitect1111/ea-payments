# Marketing reviewer enrollment readiness (Preview only)

## Current verified state

- The authenticated reviewer email and a key generated under the reviewer's independent control are not available in the verified repo/configuration.
- The connected EA Admin Users read returned no active users; the existing active membership records were customer/demo/owner identities, not an independent reviewer. No identity from those records is eligible to substitute for Sophia.
- The current registration page and API use `requireEACPAdminAction` / `requireFactoryPreviewAdminScope`, which require `admin:manage`. They are not a least-privilege reviewer enrollment path.
- The Preview storage membership schema has general roles (`viewer`, `staff`, `manager`, `admin`, `owner`); it has no marketing-reviewer role. Granting `staff` would include unrelated Factory write capabilities. Do not use that as a shortcut.
- The PR Preview health endpoint was previously verified ready; no credentials or reviewer key were read or changed here.

## Exact current Preview URL

`https://ea-payments-9yqq1xdnd-the-architects-projects-cc813778.vercel.app/admin/ea-factory/marketing-reviewers`

This currently resolves to the admin-only registration page. It is **not yet a working Sophia enrollment link** and should not be sent as an enrollment action until a dedicated reviewer role and narrowly scoped EACP authorization are implemented and deployed. The protected Preview sign-in is the existing EA admin magic-link/OTP route; it does not create or establish Sophia as an account.

## Reviewer-side signing utility

The PR adds `scripts/eacp/sign-marketing-review.mjs`. It accepts the existing canonical EA Guard statement and an encrypted Ed25519 PKCS#8 PEM file, reads the passphrase from an interactive terminal with echo disabled, validates the statement and exact candidate binding shape, and writes only the detached signature envelope to stdout. It contains no network calls and never writes private key material. The reviewer must use an independently controlled signing environment and retain the private key there. No reviewer key was generated.

Run from the repository checkout after a reviewer has received the exact candidate-bound statement:

```powershell
node scripts/eacp/sign-marketing-review.mjs sign .\review-statement.json .\reviewer-private-key.pem
```

The emitted envelope is submitted by the authenticated reviewer to the EACP approval form. The server still independently checks the external public-key allowlist, EACP registration, reviewer identity, candidate/deployment pins, creator separation, signature and freshness. The signer does not create an approval.

The signer was tested only with an in-memory fictional Ed25519 key and synthetic candidate; it did not create or export a real private key.

## Exact owner provisioning action still required

1. Sophia independently provides her verified existing EA-authenticated email and Ed25519 **public** key through an approved private channel after generating her own key in an independently controlled environment. Do not ask for or transmit her private key.
2. The release owner designates that verified identity as the independent reviewer. An EA administrator must first implement and deploy a dedicated `marketing-reviewer` role with EACP-only authorization. The current role model and database policy do not provide it; do not grant administrator or staff access.
3. After that least-privilege role exists, an authorized Vercel administrator adds the real reviewer email, owner-assigned key ID and public key to `EA_GUARD_MARKETING_TRUSTED_REVIEWERS_JSON` in the `ea-payments` project, **Preview environment only**, then redeploys Preview. Keep Production unset.
4. Sophia signs in using the existing EA passwordless authentication flow, opens the reviewer-only enrollment page, registers the configured key ID, reviews the candidate evidence, and signs the exact candidate-bound statement.
5. An EACP administrator creates the candidate-bound pending record; approval remains blocked until the independent signature is verified. Do not activate Production as part of enrollment.

No identity, key, database membership, environment variable, approval, or production setting was created or changed by this preparation.
