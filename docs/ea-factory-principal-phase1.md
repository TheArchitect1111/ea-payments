# EA Factory Principal — Phase 1 foundation

Base: 4623e0045b4a19893c98ed9062fc33bef79ab5bf (ea/final-release-preview-20261205).

## Audit and architectural decision
- Existing Factory scheduler: lib/factory-orchestrator.ts; registry: lib/factory-capabilities/index.ts; queue: lib/factory-queue.ts. Keep one dispatcher.
- Durable state: lib/factory-project-context.ts and lib/factory-project-store.ts. Existing claims: lib/factory-project-claim.ts. Preview claims use the existing Preview worker claim implementation.
- Existing build retries and QA gates: lib/factory-capability-gates.mjs. Publishing capability creates an internal review preview, not external production publication.
- Existing agents: lib/agents/orchestrator.ts and registry, with client context and completion evidence checks.
- package.json contains local EA chassis, capability, website and workspace packages; do not duplicate them.
- No new orchestration dependency in Phase 1: native EA orchestration is already present. Evaluate additional open-source tooling only against demonstrated gaps.

## Implemented
Read-only Factory Principal policy and registry adapter. Preview-only, synthetic-project inspection grant, explicit project scope and capability allowlist. Publishing/notification require review. Unknown/terminal states and unknown capability IDs are blocked. Every result has dispatch:false. No API, permission issuance, new worker, provider cost, or database migration. Existing execution paths remain unchanged.

## Authority boundary
The caller must independently authenticate and resolve the project, tenant ownership and synthetic eligibility before passing a grant and context. The grant type and policy are not authentication or proof of tenant isolation. Do not expose the adapter as a public endpoint or treat a proposed decision as an execution authorization. Production, external publishing, billing, email, secrets and destructive operations are outside Phase 1 authority.

## Verification
Run: node --test tests/factory-principal-policy.test.mjs
Then run existing Factory orchestrator, project-context, claim, capability registry, retry and brick certification suites. Test adapter with actual Preview synthetic context before granting any dispatch authority.

## Phase 2 acceptance gate
Bind trusted identity and persisted mandate to project scope; integrate authorized decisions with the existing claim/scheduler rather than adding a second dispatcher. Translate approved website/portal images and explicit business requirements into manifest work orders. Require evidence for chassis and brick selection, bounded retries, idempotency, tenant isolation, QA and review approval. No production promotion without explicit authorization.
