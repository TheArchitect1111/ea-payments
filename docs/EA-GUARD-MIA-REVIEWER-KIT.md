# EA Guard — Mia's independent marketing reviewer kit

This kit does not enroll Mia or make a decision for her. It preserves independent key custody and leaves the release protected.

## Mia's review

**Welcome.** You are reviewing one exact EA public website candidate. Review the assigned Preview and evidence, answer each checklist item based on what you observed, then choose approve, reject, or request corrections. Your signed result is checked and stored in EACP. A review approval does not deploy the website.

**Certified website Preview:** [Open the certified website candidate](https://ea-payments-7ylul0z90-the-architects-projects-cc813778.vercel.app). After enrollment, the reviewer workspace also shows the exact branch, commit, deployment ID, and the Preview URL pinned to Mia's particular assignment. Review that assigned URL if it differs.

**Review checklist:**

- Confirm the repository, branch, commit, deployment ID, and URL match the EACP assignment.
- Check the approved public catalog and offering information.
- Follow offering actions and verify they lead to the expected inquiry or consultation route.
- Inspect layout and controls on a phone-sized screen and a larger screen.
- Check navigation, labels, keyboard focus, and basic usability.
- Check claims and content for clarity and accuracy.
- Check that the contact path explains what happens after an inquiry.
- Confirm checkout and live payments remain disabled for this release.
- Record any evidence or correction notes. Mark an item “Not verified” when the evidence is insufficient.

## No-terminal key setup and signing

1. Open the [browser key setup page](https://ea-payments-3jm5jhea6-the-architects-projects-cc813778.vercel.app/review/marketing/prepare) on a device you control. Choose a private passphrase of at least 16 characters. The browser creates an Ed25519 key and downloads an AES-GCM encrypted private-key file. The private key is never uploaded.
2. Share only the displayed public key and the EA email you will use for OTP with the owner through the approved private channel. Keep the encrypted file and its passphrase private.
3. After the owner registers the public key in Preview and sends the one-use invitation, open the email, follow its link, and complete the existing email OTP.
4. In the [review workspace](https://ea-payments-3jm5jhea6-the-architects-projects-cc813778.vercel.app/review/marketing), open the assignment, inspect the pinned site, complete the checklist, choose a decision, select the encrypted key file, and enter its passphrase. Signing happens inside your browser. Only the signed decision is submitted to EACP.
5. The workspace reloads your EACP assignment and displays a readback with the stored decision, verification time, and statement/signature SHA-256 digests. If the readback is missing after submission, do not submit again; ask the owner to inspect that assignment.

The three signed decisions are **Approve**, **Reject**, and **Request corrections**. Approval is enabled only when every check passes. Rejecting or requesting corrections requires at least one item to be marked as needing correction or not verified. EACP verifies the Ed25519 signature, reviewer identity, candidate/deployment pins, freshness, and checklist before storing any decision.

## Owner enrollment actions

1. Wait for Mia to provide her verified EA email and public key. Do not create a key for her. Assign a unique key ID and add this entry to the existing `EA_GUARD_MARKETING_TRUSTED_REVIEWERS_JSON` array in the **Preview** environment only, preserving other active reviewer entries:

   ```json
   [{"reviewerId":"<Mia verified EA email>","keyId":"<owner-assigned unique key ID>","publicKeyPem":"<Mia public key PEM>","active":true}]
   ```

   Use the [ea-payments Vercel environment settings](https://vercel.com/the-architects-projects-cc813778/ea-payments/settings/environment-variables). Do not add this reviewer to Production. Redeploy the protected Preview branch so it loads the public-key binding.

2. Sign in through existing EA authentication and open the [Preview reviewer administration page](https://ea-payments-3jm5jhea6-the-architects-projects-cc813778.vercel.app/admin/ea-factory/marketing-reviewers). Enter the exact candidate-bound EACP launch ID, Mia's verified email, and an expiry from 1 to 24 hours. Choose **Create and email invitation**. The operation creates the pending assignment and emails its one-use invitation. No reviewer role exists until Mia verifies the invited email by OTP and claims it.

3. After Mia submits, inspect the signed decision through the existing EACP approval center. Approval remains subject to the existing independent signature verification and release governance. Do not approve or deploy on Mia's behalf.

## Security and preparation status

- The app stores only the public key, signed statement, signature, and verification digests. It does not receive the private-key file or passphrase.
- No Mia identity, key, invitation, checklist result, signature, or approval has been invented or created.
- No independently controlled cloud-agent signing environment has been verified. The browser flow is prepared for Mia as the independent human reviewer; the decision stays under Mia's control.
- The tested examples use fictional keys only. Production settings and the workstation runner were not changed.
