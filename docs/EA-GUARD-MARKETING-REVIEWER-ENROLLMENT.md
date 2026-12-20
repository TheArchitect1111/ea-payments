# EA Guard marketing reviewer enrollment

Use the current [Mia reviewer kit](./EA-GUARD-MIA-REVIEWER-KIT.md) for the plain-language welcome, mobile checklist, browser key generation/signing, decision choices, and EACP receipt verification.

## Owner enrollment sequence

1. Mia opens the protected Preview key-preparation page and creates an Ed25519 key in her browser. She keeps the downloaded AES-GCM encrypted private-key file and passphrase. She shares only her verified EA email and public key through the approved private channel.
2. The owner validates the email identity and public key, assigns a unique key ID, and places that exact reviewer entry in `EA_GUARD_MARKETING_TRUSTED_REVIEWERS_JSON` for the protected **Preview** environment only. No production binding is required or permitted for this preparation.
3. After the Preview redeploy loads the trust binding, an authenticated EACP owner opens the reviewer administration page, enters the candidate-bound launch ID and the same verified email, chooses an expiry from 1 to 24 hours, and creates the one-use invitation.
4. Mia opens the invitation, completes existing email OTP, and claims the scoped reviewer role. Authentication and invitation email must resolve to the same trusted address. The role grants access only to her assigned tenant records.
5. Mia inspects the exact pinned candidate, completes the checklist, and signs one decision locally. EACP verifies her identity, public key, signature, candidate and deployment binding, freshness, and checklist before persisting the decision.
6. The reviewer workspace performs a fresh EACP readback and requires the stored decision, verification timestamp, statement digest, and signature digest. If confirmation fails after submission, Mia must not submit again; the owner should inspect the existing assignment.

## Security boundaries

- Reviewer private keys and passphrases stay in the reviewer's browser/device. The application receives only the public key during owner registration and `{ statement, signature }` at decision submission.
- Reviewer OTP, one-use invitation, exact email, tenant and assignment all must agree. Owner/preparer and reviewer identities must differ.
- The reviewer decision is not a production deployment or release approval. Existing EACP and production governance remain in force.
- Do not use Mia's Run 6 payment key. The marketing key format and reviewer trust binding are separate.
- No real reviewer key or invitation has been generated for this package. Mia must perform key creation and email verification herself.

## Routes

- Browser key preparation: `/review/marketing/prepare`
- Reviewer workspace: `/review/marketing`
- Reviewer enrollment: `/review/marketing/enroll?invitation=<owner-issued-one-use-token>`
- Owner reviewer administration: `/admin/ea-factory/marketing-reviewers`

The route paths are relative to the exact protected Preview deployment identified in the EACP assignment. Do not use a different branch alias if the assignment pins another candidate.
