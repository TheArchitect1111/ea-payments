# EA Guard marketing reviewer enrollment

## Verified implementation

- PR: `#666`, branch `ea/governance-dependency-repairs-20261219`. The PR head and current Preview deployment are recorded directly in GitHub and Vercel.
- The protected Preview health endpoint returned `200` and `{"ready":true,"check":"factory-preview-storage"}` after the reviewer migration was applied.
- Supabase project: AYF Sandbox (`yhixbqotpdoxiiosvrrs`), Preview schema only. Migration `eacp_marketing_reviewer_access` is recorded and applied.
- Assignment records are isolated in `ea_factory_preview.marketing_review_assignments`, with forced RLS. Runtime grants are limited to `SELECT`, `INSERT`, and `UPDATE`; no runtime delete privilege. The membership constraint preserves existing `preparer` access and adds only `marketing_reviewer`.
- Reviewer sessions use existing email OTP and require an owner-issued, one-use, expiring invitation. They are bound to one mapped tenant, reviewer email, launch, commit, and protected deployment. Existing broader memberships cannot be downgraded or augmented by invitation.
- Reviewers are redirected away from all `/admin` pages. Their routes read only unexpired assignments for their email and persist a signed decision only after server verification of the Ed25519 key, registered reviewer, creator separation, timestamp, launch ID, commit, deployment ID and URL.
- Reviewer private keys are never generated or held by the app. `scripts/eacp/create-marketing-review-keypair.mjs` lets the reviewer create and encrypt their own key on their own computer. `scripts/eacp/sign-marketing-review.mjs` signs an exact statement locally with no-echo passphrase input.

## Protected Preview links

- Reviewer enrollment entry, to be used only after an owner creates an invitation: `https://ea-payments-git-ea-gove-1bbd60-the-architects-projects-cc813778.vercel.app/review/marketing/enroll?invitation=<one-time-token>`
- Reviewer workspace after OTP and invitation redemption: `https://ea-payments-git-ea-gove-1bbd60-the-architects-projects-cc813778.vercel.app/review/marketing`
- Owner EACP reviewer page: `https://ea-payments-git-ea-gove-1bbd60-the-architects-projects-cc813778.vercel.app/admin/ea-factory/marketing-reviewers`

The enrollment URL without a real invitation is not an enrollment invitation. No identity or key was substituted for Sophia, and no real invitation has been issued.

## Consolidated remaining enrollment actions

### Verified sequence and cloud custody

1. The reviewer sends the owner their verified EA-authenticated email and public key through the approved private channel. The owner registers that exact email/key pair in the Preview-only trust registry. This permits passwordless OTP delivery but grants no session or assignment access.
2. The owner creates the candidate-bound pending EACP assignment and sends its one-use invitation in the same owner-authorized operation. The assignment remains pending; it does not enroll the reviewer.
3. The invitee opens the link, enters the trusted email, and completes existing OTP. This proves control of the email before the database consumes the invitation and grants the scoped reviewer role. An untrusted/mismatched email, invalid/expired/revoked invitation, or existing broader membership fails closed.
4. Only after the claim can the reviewer inspect the assigned candidate and submit an independently signed decision.

No verified evidence shows that Sophia's existing cloud environment provides persistent independent Ed25519 key custody or excludes EA implementation operators from the signing key. The project has no cloud-agent signing adapter. Do not use a cloud agent until its operator can verify persistent protected storage, exclusive key control, independent identity, and that implementation operators cannot access or invoke the key. The prepared route is an independent human reviewer using their own interactive terminal and Node.js on Windows, macOS, or Linux; no new account or subscription is needed.

The current PowerShell example below works on Windows. On macOS/Linux, use paths under the reviewer's home directory, for example after creating the directory with `mkdir -p "$HOME/.ea-guard"`:

```sh
node ./scripts/eacp/create-marketing-review-keypair.mjs "$HOME/.ea-guard/marketing-review-private.pem" "$HOME/.ea-guard/marketing-review-public.pem"
```

1. Sophia runs this on her own Windows computer from a checkout containing the merged or PR branch code:

   ```powershell
   node .\scripts\eacp\create-marketing-review-keypair.mjs "$env:USERPROFILE\EA-GUARD-marketing-review-private.pem" "$env:USERPROFILE\EA-GUARD-marketing-review-public.pem"
   ```

   At the two prompts, she enters and confirms a passphrase of at least 16 characters. Input is not echoed. The encrypted private key stays in her profile; she sends Robert only the displayed/saved public key and her verified EA-authenticated email through the approved private channel. The utility refuses to overwrite files and makes no network calls.

2. The EA owner confirms the authenticated email and assigns a unique key ID. A Vercel project administrator adds this JSON to the `Preview` environment of the `ea-payments` project, leaving Production untouched:

   ```json
   [{"reviewerId":"<Sophia verified EA email>","keyId":"<owner-assigned unique key ID>","publicKeyPem":"-----BEGIN PUBLIC KEY-----\\n<Sophia public-key body>\\n-----END PUBLIC KEY-----\\n","active":true}]
   ```

   Project environment settings: `https://vercel.com/the-architects-projects-cc813778/ea-payments/settings/environment-variables`. The environment-variable API returned `403` for this session, so I could not add or verify this binding. Use Preview only and redeploy that Preview branch after setting it.

3. After the Preview has the public key, an existing EACP owner opens the owner page above, enters the exact EACP launch ID and Sophia’s registered email, chooses an expiry (1–24 hours), then selects **Create and email invitation**. The database accepts creation only from the persisted organization owner. The one-use URL goes only to Sophia’s registered email.

4. Sophia opens the email link, enters the same EA email, uses the existing email OTP, and redeems the invitation. She reviews the pinned candidate/evidence, downloads the statement, signs it locally, and pastes the complete `{statement, signature}` JSON envelope into the reviewer workspace. The app never receives her private key.

5. The owner then uses the existing EACP approval path. The reviewer decision itself remains independently verified and durably recorded; approval still requires the existing candidate-bound signature verification and applicable release governance.

## Verification completed

- 35 focused tests passed, including the existing negative approval cases (missing/incorrect key, wrong reviewer, preparer/reviewer conflict, stale signature, mismatched commit/deployment) and new invitation token, public-key utility, role-boundary and storage-contract cases.
- Targeted ESLint passed after repairing the initial enrollment page prerender issue.
- Protected Preview rendered the mobile enrollment page with HTTP 200; Preview health returned `ready:true`.
- The initial Preview deployment failed on a `useSearchParams` Suspense requirement; the page was repaired to use server-provided `searchParams`, and the corrected deployment became `READY`.
- No reviewer invitation or real key was generated. No production setting was touched.
