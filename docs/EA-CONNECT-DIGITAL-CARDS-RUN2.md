# EA Connect Digital Cards — Run 2 checkpoint
Date: 2026-11-30. Isolated development branch. Partial implementation only; productionEligible:false.

Added:
- src/bricks/ea-connect-digital-cards/core.mjs: field validation, explicit public contact visibility, owner/tenant scoped draft/publish/unpublish transitions, revision checks, public DTO, escaped/folded vCard, consent/verified entitlement predicate, compare-and-swap storage port with independent read-back.
- scripts/test-ea-connect-digital-cards.mjs: 23 assertions exercised in the isolated JS runtime using the same function bodies. The standard URL parser branch was not exercised there. The test is intended for Node execution from the repository; full Node/build/CI not executed.
- app/portal/[slug]/connect/cards: synthetic-only, flag-gated editor/card preview, sample contact export and sample QR. No public card route or real publish action. Uses existing module session, active membership and installed-module checks. No private data persisted, no actual lead or payment operations. No flags changed.
- Existing canonical connect registry, clients and legacy capture unchanged.

Blocking completion:
- Direct git clone failed in the working container (DNS unavailable). GitHub connector permitted source read/write, not running the full repo.
- lib/bricks/durable.ts uses Airtable write/read-back and does not expose atomic revision compare-and-swap. Do not use it to claim atomic publish/revoke or uniqueness. Need authoritative transactional Preview storage and verified tenant identity mapping before implementing the concrete port (including unique tenant/owner card constraint, public read projection, no cache and revocation).
- Self-service account provisioning, public card/vCard/QR endpoints, persisted card management, consent capture, registrar integration, outbound automation, paid entitlement and provider verification still pending. Pricing not approved.
- Source-level actor/consent/entitlement checks are not a substitute for trusted server identity, recipient-bound consent, actual verified payment, durable dispatch or rate limiting. No certification granted.
- Preview route is intentionally inaccessible unless Preview flags and synthetic tenant admission are explicitly configured. Never enable for a live client or production.

Next: complete these Run 2 items on a reconciled repo with an executable environment and verified Preview transactional storage; then run Run 3 evidence gates. No deployment, merge or production write requested.
