# EA Guard Marketing Reviewer and EACP Approval Contract

## Trust boundary

The application accepts only Ed25519 public keys from the external environment binding `EA_GUARD_MARKETING_TRUSTED_REVIEWERS_JSON`. The private key must remain with the designated reviewer in their approved signing system. Do not store private keys in EA Payments, Vercel, the EACP store, workflow artifacts, or this repository. This binding is distinct from `EA_STACK_REVIEW_PUBLIC_KEY` and from payment Run 6 keys.

The JSON binding is an array of trusted reviewer entries:

```json
[
  {
    "reviewerId": "<independent-reviewer-account-email>",
    "keyId": "<owner-assigned-marketing-key-id>",
    "publicKeyPem": "<reviewer Ed25519 PUBLIC key in PEM format>",
    "active": true
  }
]
```

Only public keys belong in this configuration. An implementation operator cannot register an arbitrary key: the authenticated account email and submitted key ID must match this external trust binding. Registration is persisted in the existing EACP store with the key fingerprint. Active key replacement is rejected until the separately governed key-rotation process is completed.

## Authenticated workflow

1. An EA administrator provisions the independent reviewer's public key and owner-assigned key ID in the Preview environment binding.
2. The authorized Preview build loads the binding. The independent reviewer signs in to the admin portal and opens `/admin/ea-factory/marketing-reviewers` to self-register the configured key ID.
3. An authenticated EACP administrator opens `/admin/ea-factory/launches` and creates a pending marketing record. The UI starts with the existing certified candidate and deployment pins; it captures the authenticated creator identity. No approval, deploy, publish, or checkout action is performed by record creation.
4. The independent reviewer verifies the candidate, deployment, receipt evidence, and release scope using primary evidence. Outside the implementation runtime, the reviewer signs the canonical statement below using their private key.
5. The reviewer signs into the same authenticated system and submits the detached signature through the EACP approval form. The approval mutation verifies the account identity, registration, key fingerprint, timestamp, signature, and exact candidate/deployment binding before it can persist an approval.

The reviewer must not be the account that created the candidate-bound EACP record. Rejection and revision requests remain available without a signature; only an approval decision requires the independent signature. Unbound legacy EACP records are unchanged by this marketing-specific gate.

Marketing website release intent is also classified from the persisted goal, deliverable, and notes, even when the optional release binding is omitted. Such a record remains pending and approval fails with `EACP_MARKETING_CANDIDATE_BINDING_REQUIRED` until an administrator adds exact candidate and protected Preview deployment pins. The same decision mutation is used by the admin route and other EACP launch entry points, so creating a marketing release through a generic path cannot remove the review requirement. Ordinary non-marketing EACP approvals retain their existing behavior.

## Signed statement

The reviewer signs the UTF-8 bytes of JSON with recursively sorted object keys and unchanged array order. The statement object contains exactly these fields:

```json
{
  "version": "ea-guard-marketing-review/v1",
  "launchId": "<EACP launch ID>",
  "decision": "approved",
  "candidate": {
    "repository": "TheArchitect1111/ea-payments",
    "branch": "ea/guard-marketing-qr-fix-20261219",
    "commitSha": "faaeef41751c2f83728a40cdb4f9628cfda03747",
    "deploymentId": "dpl_26TQqyCvMT1TdgaMeAHphDLb9184",
    "deploymentUrl": "https://ea-payments-7ylul0z90-the-architects-projects-cc813778.vercel.app"
  },
  "reviewerId": "<registered-reviewer-account-email>",
  "keyId": "<registered-key-id>",
  "reviewedAt": "<UTC ISO-8601 timestamp within the preceding 24 hours>"
}
```

The submitted envelope has `statement` set to that object and `signature` set to standard base64-encoded detached Ed25519 signature bytes. The service rejects missing signatures, wrong keys, unregistered reviewers, mismatched commit or deployment, an expired timestamp, and the candidate preparer acting as reviewer. Verified statement/signature digests, key fingerprint, reviewer identity, and verification time are retained in EACP.

## Current administrator authorization action

After this branch is accepted and a protected Preview deployment exists, the release owner must designate an independent reviewer and authorize their public key. In Vercel, open the ea-payments project, select **Settings → Environment Variables → Add**, set the name to `EA_GUARD_MARKETING_TRUSTED_REVIEWERS_JSON`, select **Preview** only, and set the value to the JSON shape above using the real reviewer email, assigned key ID, and public key from that reviewer. Keep the private key with the reviewer. Apply the change only to the protected Preview deployment; do not add a Production binding or promote the deployment.

The reviewer can then complete the authenticated registration and review steps. Until the public trust binding and independent reviewer are authorized, no candidate-bound EACP approval can succeed.
