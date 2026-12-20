# EA context v1

EA coordinates acquisition, design, production and delivery through existing governed infrastructure. Preserve approved intent, security, accessibility, licensing, tenant isolation, pricing and delivery restrictions. This integration is separate from storefront PR #662. No production authority is conveyed.

## Retrieval

Authorized sessions should pin one reviewed commit. Read AGENTS.md, this file, config/ea-stack-index.json and config/capability-inventory.json at that same SHA. For example, run `git show HEAD:docs/ea-stack-v1.md` and `git show HEAD:config/ea-stack-index.json`. Use repository access or a scoped export. No assistant memory, account configuration, customer data or signing authority travels with this context.

## Work orders

Define the outcome and observable test first. Green means verified. Yellow means stop to test an assumption. Red means pivot or block. Call defaultCapabilityRegistry.discoverStack(order, artifacts) with a server-scoped project context. Check the source contracts and approved decisions referenced by returned IDs. Never interpret a reference, design direction, provisional route or skin brief as a finished product. Use the Repository Library under EA Factory administration. The canonical module inventory controls assembly certification.

Choose reuse, enhance, integrate, then build in that order. Record payload.product for an offering and payload.decision for any deviation. For each prior strategy include payload.gaps[strategy] with capability, reason and project artifact ID in artifact. Preserve both the requested outcome and exact inputs. The existing builder produces a draft. Completion of a builder is separate from customer acceptance. Maintain EA Guard, EACP, Director, admin and delivery gates. Never spend, send or publish based on a demo.

## Evidence and knowledge

Keep project artifacts append-only. Preserve approved layouts, component and brand decisions in creative_direction, defects, rejected alternatives and repairs in review_checklist, and independent review evidence in experience_review. Link their IDs to planning. Do not put customer decisions or asset bytes in the shared registry. Keep evidence in its original organization. Only reuse externally when authorized and rights-cleared.

Require actual desktop and mobile or equivalent rendered inspections, functional checks, accessibility and brand fit, zero critical defects, and 9/10 or better. All offering types inherit this floor. A screenshot hash is an identifier, not proof of quality. An independent trusted reviewer must inspect the actual render. The Factory verifier consumes signed experience_review data and the controller consumes a signed statement via its existing evidence file. See lib/factory-premium.mjs and services/ea-execution-controller/src/stack.ts for the two contracts. The issuer must keep its private key outside EA workers. EA_STACK_REVIEW_PUBLIC_KEY is a PEM Ed25519 verification key. No issuer is provisioned here.

## Proposal work

For a targeted commercial recommendation, apply the [canonical EA Client-First Proposal Excellence Standard](https://github.com/TheArchitect1111/ea-operating-system/blob/f08012f1b119a7228dbf28047d47b03b07ab9771/docs/EA-PROPOSAL-EXCELLENCE-STANDARD.md). Use tenant-scoped discovery, treat derived recommendations as preliminary and require an independently reviewed exact artifact before existing approval. Never infer outbound readiness from a draft or from a verified marketing release.

## Validation and rollback

Run node --import tsx scripts/index-ea-stack.mts, node scripts/test-ea-stack.mjs and node --import tsx scripts/demo-ea-stack.mts <private-output-directory>. Inspect generated outputs and the exact target before any promotion. Reject stale evidence, failed isolation or threshold regressions. Keep the branch isolated until trusted issuer handoff, existing project migration and protected end-to-end review pass. Roll back by reverting the integration commit through normal protected review. Do not erase prior artifacts or relax authorization.
