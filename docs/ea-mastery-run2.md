# EA Mastery Run 2 — isolated integration candidate
Base Run 1: a0cf654df7f8b4eafb78207f0d27553dbcce8912.

## Implemented
- Existing Training Hub receives a mobile-first pilot panel. Existing Amanda and assigned training remain unchanged.
- API uses the EA Brick guard, viewer minimum, active canonical membership record, training admission, exact preview tenant allowlist, same-origin mutations, validated request and server-side identity. Disabled outside Vercel Preview.
- Enrollment uses a composite unique key; PostgREST version-conditional update is the compare-and-swap boundary; durable read-back required. No memory fallback. Candidate SQL restricts access to a server-only service role; service role bypasses RLS, so EA's application scope is mandatory. No direct browser database access.
- Internal provider adapter reuses EA AI gateway and only public approved starter-course excerpts. Draft stays review-only. No public draft endpoint, no automatic publication, no spend authorizations.
- Mobile UI supports one question, confidence, explanations, source references, feedback, saved progress and replay-safe retry.

## Verification boundary
The connected Supabase inventory did not contain a verified dedicated Mastery preview project; production and AYF were excluded. The SQL is a schema candidate, not an applied migration. No actual database, authentication, AI, browser, backup or paid usage was exercised by the fixture tests. No production environment variables changed.

## Required hosted verification
1. Identify/provision an authorized isolated EA Mastery Preview DB (no production copy), create schema through the proper migration workflow, verify grants, RLS, isolation, concurrency and recovery with synthetic tenants.
2. Only on this branch, configure EA_MASTERY_ENABLED=1, EA_MASTERY_PREVIEW_TENANTS as JSON array of explicit slug/organizationId pairs, EA_MASTERY_PREVIEW_SUPABASE_REF and EA_MASTERY_PREVIEW_SUPABASE_SERVICE_ROLE_KEY (matching dedicated legacy service role token). Leave AI draft disabled by default.
3. Verify Vercel protection and deployed commit; run actual Alpha/Beta membership checks and mobile browser sessions; verify save, retry, resume, cross-learner/cross-tenant denial and unentitled access.
4. Review course accuracy and expand owner's curriculum; integrate reviewed Factory/Welcome Kit/Academy assignments. Provider adapter requires durable spend admission and source review before enabling live generation. No marketplace payment or production activation yet.
