# Feature Specification: Marketing EA Guard and EACP Independent Review

**Request:** Register trusted marketing reviewers, persist candidate-bound EACP launch records, and require an independently signed approval before any candidate-bound record can become approved.
**Project/tenant:** EA Payments / Efficiency Architects marketing candidate
**Owner:** EA release owner
**Status:** Implementation branch; production deployment and approval remain blocked

## Intent

Provide a reusable authenticated review path where a marketing candidate's repository, branch, commit, Vercel deployment, and initiating administrator are stored in EACP. A registered independent reviewer must submit a detached Ed25519 signature that verifies against a trusted public key provisioned outside application source and binds the exact candidate before EACP can mark that record approved.

## Scope

### In scope
- [x] Self-registration of an authenticated reviewer only when their identity and key ID match the external EA Guard trusted reviewer configuration.
- [x] Candidate-bound EACP records created through the existing authenticated EACP launch interface.
- [x] Mandatory signature verification for approval of candidate-bound records.
- [x] Negative tests for absent signature, wrong key, mismatched commit, mismatched deployment, unauthorized reviewer, and reviewer/initiator collision.

### Out of scope
- [x] Production deployment, promotion, EACP record mutation in a live environment, or approval.
- [x] Private signing-key storage, key generation, reviewer identity invention, or signature fabrication.
- [x] Changes to the certified storefront candidate or its acceptance evidence.

## Source of truth

- Existing authenticated EACP launch and approval handlers under app/api/ea-factory/launch.
- Existing durable EACP store in lib/eacp-store.ts.
- Existing Ed25519 review precedent in lib/factory-premium.mjs and docs/ea-stack-v1.md.
- Certified candidate commit faaeef41751c2f83728a40cdb4f9628cfda03747; Preview deployment dpl_26TQqyCvMT1TdgaMeAHphDLb9184.

## Protected invariants

- The existing certified candidate and all prior evidence remain immutable.
- Authenticated EACP access and tenant scoping remain required.
- Candidate-bound approval is impossible without a valid signature from a registered, independently authenticated reviewer.
- Private signing keys remain outside EA Payments, deployment secrets, and implementation control.
- No production deployment, promotion, publishing, or approval is performed by this change.

## Acceptance criteria

1. A trusted reviewer can self-register only when the authenticated email and key ID match externally provisioned trusted public-key configuration.
2. The existing authenticated EACP launch interface can create a pending record bound to repository, branch, commit SHA, deployment ID, deployment URL, and creator identity.
3. The approval service rejects a missing signature, untrusted key, mismatched commit, mismatched deployment, unregistered reviewer, stale review, or reviewer who initiated the candidate.
4. A valid registered reviewer signature over the canonical candidate-bound statement is persisted as verification evidence before approval.
5. Negative tests cover all specified rejection conditions; a positive synthetic signature fixture proves the valid path.
6. No production behavior is deployed or activated by this implementation.

## Verification plan

- Run the new isolated Node test suite for reviewer registration and approval signature verification.
- Run TypeScript checking for changed server/UI contracts.
- Review git diff and PR checks on the exact isolated branch commit.
- Do not repeat storefront acceptance tests or deploy production.

## Rollback condition

Any test or review showing an unsigned or candidate-mismatched path can reach approved status blocks merge. Roll back this isolated branch by closing the draft PR and leaving the certified candidate and deployment unchanged.

## Completion evidence

Implementation PR, exact branch commit, new negative-test output, and passing applicable hosted checks. Production review and EACP approval remain unperformed.
