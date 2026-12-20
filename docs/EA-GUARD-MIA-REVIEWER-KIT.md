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

1. Open the [browser key setup page](https://ea-payments-git-ea-gove-1bbd60-the-architects-projects-cc813778.vercel.app/review/marketing/prepare) on a device you control. Choose a private passphrase of at least 16 characters. The browser creates an Ed25519 key and downloads an AES-GCM encrypted private-key file. The private key is never uploaded.
2. Share only the displayed public key and the EA email you will use for OTP with the owner through the approved private channel. Keep the encrypted file and its passphrase private.
3. After the owner registers the public key in Preview and sends the one-use invitation, open the email, follow its link, and complete the existing email OTP.
4. In the [review workspace](https://ea-payments-git-ea-gove-1bbd60-the-architects-projects-cc813778.vercel.app/review/marketing), open the assignment, inspect the pinned site, complete the checklist, choose a decision, select the encrypted key file, and enter its passphrase. Signing happens inside your browser. Only the signed decision is submitted to EACP.
5. The workspace reloads your EACP assignment and displays a readback with the stored decision, verification time, and statement/signature SHA-256 digests. If the readback is missing after submission, do not submit again; ask the owner to inspect that assignment.

The three signed decisions are **Approve**, **Reject**, and **Request corrections**. Approval is enabled only when every check passes. Rejecting or requesting corrections requires at least one item to be marked as needing correction or not verified. EACP verifies the Ed25519 signature, reviewer identity, candidate/deployment pins, freshness, and checklist before storing any decision.

## Standalone offline signing utility

- [Download the standalone offline signer HTML](./EA-GUARD-Mia-Offline-Signer.html). It is one file with the existing browser crypto module embedded, so it needs no server or network access. The CSP denies network connections and external assets.
- SHA-256: `6cb72ecdf83f44486faca1dfc287c5849d4ff81d77b43b0750c110644f48235e`.
- To check the downloaded file on Windows, run `Get-FileHash .\EA-GUARD-Mia-Offline-Signer.html -Algorithm SHA256` in PowerShell and compare the hash above. On macOS/Linux, run `shasum -a 256 EA-GUARD-Mia-Offline-Signer.html`.
- Use **Create your independent marketing key** to create the encrypted private-key file and public key. Share only the public key and verified EA email; keep the encrypted file and passphrase. The local file must have secure WebCrypto; if the browser blocks it, use the protected Preview key-preparation page.
- After OTP enrollment, keep the [review workspace](https://ea-payments-git-ea-gove-1bbd60-the-architects-projects-cc813778.vercel.app/review/marketing) open. Complete the checklist and decision, expand **Review exact signed statement**, and choose **Download unsigned statement for offline signing**.
- Open the saved offline HTML file, paste/select that exact statement JSON, choose the encrypted private-key file, enter the passphrase, and choose **Validate and sign decision**. The utility downloads only the signed decision envelope. It never sends the private key or passphrase.
- Return to the same still-open review workspace, select the envelope under **Submit a signed envelope from the offline HTML utility**, then choose **Verify and submit offline signed decision**. The app verifies that the statement exactly matches the open candidate and checklist, submits it through the existing authenticated endpoint, and performs the normal EACP readback. If the readback fails or submission is ambiguous, do not resubmit; ask the owner to inspect the assignment.
- The offline utility was tested in Chromium with fictional identities and keys. It created an encrypted key, signed approve/reject/correction-request v2 statements, produced no non-file network requests, and all three envelopes passed the existing candidate-bound EACP verifier.

The HTML is built from the maintained module by `node scripts/eacp/build-offline-marketing-reviewer-signer.mjs`; the builder verifies the no-network shell and embeds the module source. The generated HTML is the file to save and hash.

## Owner enrollment actions

1. Wait for Mia to provide her verified EA email and public key. Do not create a key for her. Assign a unique key ID and add this entry to the existing `EA_GUARD_MARKETING_TRUSTED_REVIEWERS_JSON` array in the **Preview** environment only, preserving other active reviewer entries:

   ```json
   [{"reviewerId":"<Mia verified EA email>","keyId":"<owner-assigned unique key ID>","publicKeyPem":"<Mia public key PEM>","active":true}]
   ```

   Use the [ea-payments Vercel environment settings](https://vercel.com/the-architects-projects-cc813778/ea-payments/settings/environment-variables). Do not add this reviewer to Production. Redeploy the protected Preview branch so it loads the public-key binding.

2. After the Preview redeploy is READY, sign in through existing EA authentication and open the [EACP launches list](https://ea-payments-git-ea-gove-1bbd60-the-architects-projects-cc813778.vercel.app/admin/ea-factory/launches). Use only an existing launch record whose release binding matches the site Mia is asked to review; verify its repository, branch, commit, deployment ID, and URL against the assignment target. This package does not contain a verified live launch ID. If no matching record exists, create one through the existing EACP launch workflow before inviting Mia; do not invent or reuse a test ID.
3. From the launches list, open the [Preview reviewer administration page](https://ea-payments-git-ea-gove-1bbd60-the-architects-projects-cc813778.vercel.app/admin/ea-factory/marketing-reviewers). Enter that exact EACP launch ID, Mia's verified email, and an expiry from 1 to 24 hours. Choose **Create and email invitation**. The operation creates the candidate-bound pending assignment and emails its one-use invitation. No reviewer role exists until Mia verifies the invited email by OTP and claims it.

4. After Mia submits, inspect the signed decision through the existing EACP approval center. Approval remains subject to the existing independent signature verification and release governance. Do not approve or deploy on Mia's behalf.

## Security and preparation status

- The app stores only the public key, signed statement, signature, and verification digests. It does not receive the private-key file or passphrase.
- No Mia identity, key, invitation, checklist result, signature, or approval has been invented or created.
- No independently controlled cloud-agent signing environment has been verified. The browser flow is prepared for Mia as the independent human reviewer; the decision stays under Mia's control.
- The tested examples use fictional keys only. Production settings and the workstation runner were not changed.
