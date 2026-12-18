# EA Academy Run 1: Preview portal integration

Approved scope: Academy namespace in EA Mastery Preview, no production, real customer, payment, DNS, or third-party outreach changes.
Acceptance: dedicated connection verified with TLS, active EA member and explicit training entitlement plus Class Brick grant, role-correct projections, separate synthetic tenant verification, unauthenticated and cross-tenant rejection, course draft/enrollment/progress persistence, mobile/browser checks. No raw tenant state returned to a browser. Rollback: leave feature disabled; revert branch. Existing Mastery and client surfaces unchanged.

Implementation: one guarded API and role-aware workspace at /portal/{slug}/class-brick. Student sees published courses and own enrollment only. Instructors see assigned courses and aggregate counts. Organization admins see tenant-only course totals. Student enrollment stays pending. No public activation or payment. Course content and detailed assessment configuration UI remain incomplete; no course completion button before protected content delivery. Certificate and welcome kit display only domain records. Hosted routes remain disabled until explicitly configured.

Database migration already applied in approved Preview: 20261218210103 ea_academy_isolated_preview_namespace. Catalog checks verified RLS and no API-role read access. Attempted runtime-role SQL rehearsal was denied by provider; transaction rolled back and zero synthetic records remained. Do not grant additional administrative roles or use existing Mastery service credentials to work around it.

Required configuration, branch-only Preview variables: EA_ACADEMY_PREVIEW_DATABASE_URL (dedicated runtime login, no URL options), EA_ACADEMY_PREVIEW_DATABASE_CA (trusted CA from project Connect panel), EA_ACADEMY_PREVIEW_POOLER_HOST (only if using actual session pooler hostname), EA_ACADEMY_HOSTED_PREVIEW_ENABLED=true (only after credentials, synthetic tenant grants, and review). Use exact project, least privilege, and secure secret entry; never paste secrets into chat or commit them. Dedicated role currently NOLOGIN. Provision authorized synthetic EA identities with persisted organization/membership IDs and explicit training entitlements; matching Academy class_state and class_grants records. Actual direct connection, authentication, and hosted browser verification outstanding.

## Run 1 local role-workspace verification

Node 22.16.0 and local SQLite: 19 assertions passed using the role workspace, core and persistent synthetic store. Instructor draft/publication, student enrollment requests, organization administrator totals, duplicate request protection, second tenant separation and persistence after reopening verified. Portal lesson completion is deliberately unavailable before protected learning content is integrated. Welcome kit access now points to the Class Brick workspace. No hosted identity or payment was exercised.

Run: node scripts/class-brick-local/test-portal-workspace-integration.mjs

Tested Git blob IDs: portal-workspace.mjs d6b68a4ffbd22b0f6aeb1cbe36606629b58e62ce; test script cf24c3dfb4a79958b1c43cbfd3395264fb0cc547.

Hosted blocker: connected Vercel API denied environment-variable metadata access (403, request iad1:iad1:iad1:sfo1::bnc4c-1797628272599-9393b1650229). No authenticated Vercel CLI is installed in the current workspace. Runtime login remains disabled; administrator must securely provision only the dedicated role and branch-scoped preview credentials. Do not reconfigure existing Mastery credentials, production variables or access controls.

## Protected lesson authoring and access

Instructor and organization admin can write plain-text course lessons in their authorized scope. Publishing via the hosted workspace requires content for every lesson. An active student may open a published lesson and self-report completion only after opening its content. This is not assessment evidence. Pending/revoked or other-tenant students cannot retrieve the lesson. Published content is immutable in this version. Existing approved course catalog is not a complete lesson curriculum; no real content was invented or seeded. 18 synthetic domain assertions passed (actual SQL/browser checks still outstanding). Run node scripts/test-class-brick-lessons.mjs. Hosted integration and rendering unverified until credentials are configured.
