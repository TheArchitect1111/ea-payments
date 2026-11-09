# Feature Specification: TB3 HQ Login Safety

**Request:** Complete Tarris's secure access to the private TB3 HQ while preserving all existing payment and production safeguards.
**Project/tenant:** TB3 / Tarris Bouie
**Owner:** Efficiency Architects
**Status:** Draft — isolated authentication and persistence certification is blocked by missing nonproduction Supabase access.

## Intent

Reuse the existing EA portal authentication, session, password recovery, role, and TB3 authorization infrastructure. Ensure Preview and local TB3 requests cannot silently use the production Supabase project.

## Scope

### In scope
- [x] Audit the existing portal login, signed session, reset, logout, roles, private HQ layout, and API authorization.
- [x] Require a dedicated `TB3_SUPABASE_URL` for Preview/local TB3 persistence.
- [ ] Verify sign-in, recovery, logout, all nine HQ sections, and real persistence against an isolated nonproduction project.

### Out of scope
- [x] Creating or exposing passwords or user accounts.
- [x] Modifying production data or credentials.
- [x] Deploying or enabling PayPal/Printful checkout.
- [x] Contacting Tarris or family members.

## Source of truth

- Current production commit `4c4ef1418c3d395009f3b0a16812bba8a161fa3e` for TB3 HQ routes and authorization.
- `lib/auth/*`, `lib/ea-portal-auth.ts`, `lib/ea-portal-password-reset.ts`, `lib/memberships.ts`, and `lib/rbac.ts` for the existing authentication model.
- `lib/tb3/server.ts` and Supabase migrations `013_tb3_shared_tracking.sql` and `015_tb3_production_readiness.sql` for workspace persistence and isolation.
- `.specify/memory/constitution.md` and `SECURITY-MODEL.md` for mandatory safeguards.

## Protected invariants

- The production Coming Soon site and disabled checkout remain unchanged.
- Tarris HQ requires a valid portal session, exact Tarris organization identity, and active role-qualified membership.
- No Preview/local TB3 request may use the production database implicitly.
- Passwords remain user-set via the existing recovery flow; no passwords are created, displayed, or logged.
- Production data, credentials, PayPal, and Printful remain untouched.

## Acceptance criteria

1. Preview/local TB3 DB requests fail closed before network access when `TB3_SUPABASE_URL` is absent.
2. Preview/local TB3 DB requests use only the explicitly configured dedicated URL.
3. Production project selection remains backward compatible.
4. Anonymous and unauthorized users cannot read the private HQ or workspace data.
5. Sign-in, password recovery, logout, all nine HQ sections, and real database persistence pass using an isolated nonproduction user/project.
6. No production change, credential mutation, payment, order, or deployment occurs.

## Verification plan

- Run the targeted TB3 Supabase URL selection regression test with mocked fetch only.
- Reuse existing TB3 authorization contract checks without rerunning completed PayPal sandbox suites.
- Query public production routes anonymously for deny-by-default behavior.
- Run real login, recovery, logout, nine-section, and persistence acceptance only after an authorized isolated Supabase project/account is available.

## Rollback condition

Revert the local URL-selection change if it alters production project selection or sends Preview/local traffic to any non-explicit target.

## Completion evidence

Local URL-isolation repair and targeted test evidence are recorded in the task report. Production authentication and isolated database verification remain pending; no deployment is authorized.
