# EA Mastery — Run 1 engineering evidence

Status: isolated, review-only candidate; not enabled, not production-ready.

## Research and design decision

Reviewed LearnHarness README, AGPL-3.0 license, architecture, teaching methodology, `src/agent/teacher-agent.ts`, and `src/core/graph.ts`. Reference: https://github.com/amosblomqvist/learnharness. Its separation of probing, teaching, practice, persistence and graph extraction is useful. Its desktop-local files and agent implementation are not a multi-tenant SaaS security model. No LearnHarness code, prompts, assets or dependencies were imported. This is an original, smaller implementation of general learning concepts; no formal legal clearance is claimed.

EA baseline: fd60cbf22f6b3a9d069b08e08331607749ef2540.
Existing modules: `lib/modules/registry.ts` has the training entitlement, `app/portal/[slug]/learning/page.tsx` is the Training Hub, `lib/bricks/access.ts` guards organization, membership and entitlement, and `lib/bricks/durable.ts` verifies storage read-back. Existing `lib/ai/gateway.ts` is the candidate provider integration. Preserve Amanda Learning Center and existing training records. Do not introduce a duplicate portal or alter the certified registry during Run 1.

## Implemented

- Dependency-ordered, source-referenced curriculum validation and cycle rejection.
- Per-learner / organization / portal session identity and revision pinning.
- Baseline checks, remediation lesson, practice checks, next eligible node, evidence and completion of the supplied course; no claim of certified mastery.
- Server-side answer keys excluded from the next-step projection.
- Version checks and idempotency receipts. Injected atomic compare-and-swap storage port and read-back failure handling.
- Source-bounded curriculum draft provider contract, strict JSON parsing, reference allowlist, draft-only review state; no external model calls in the tests.
- Repository-grounded three-topic starter course and executable Node test files.

## Verification

Run `node --test tests/mastery-core.test.mjs tests/mastery-draft.test.mjs` from the repository root. The domain and provider assertions have been exercised with in-memory fixtures; they do not prove database isolation, hosted behavior, provider quality, full application build or authentication. Committed source read-back is checked separately. Do not represent a mock store as durable storage.

## Run 2 integration acceptance

1. Reuse authenticated Training Hub; resolve tenant and immutable learner identity from verified server session and check admission/entitlement before any access. Never take actor or tenant from request payload. Keep feature disabled by default.
2. Implement a transactional, tenant+learner-scoped storage adapter with unique session/event identity, atomic version compare-and-swap, RLS/authorization, actual read-back and concurrency/recovery tests. Existing read-back helper alone is insufficient.
3. Wire approved source retrieval and the existing AI gateway, with rate/cost limits, explicit provider data handling, source access enforcement, reviewed curriculum publication and provider failure recovery. The draft contract is not a factual verification mechanism.
4. Add a mobile-first learner interface using only projected questions, not answer keys. Build independent practice variants, richer formative feedback, evidence-based progress and a review/reassessment schedule. Expand EA owner curriculum from pinned and approved source material. Test cross-learner and cross-tenant denial, stale writes, provider failure and resume.
5. Verify with synthetic Alpha/Beta tenants in protected Preview; no real client data or production secrets. Integrate Factory, Welcome Kit and Academy by approved course assignment; commerce and maintenance readiness remain certification gates.

Commercial plans, pricing, public marketplace listing and claims of educational efficacy remain unapproved. No production merge, payment activation, database change or publication in Run 1.
