# Implementation Plan: EA Final Launch Recovery

## Constitution check

- Approved source: user request and existing Preview/Experience Director contracts.
- Protected invariants: `SECURITY-MODEL.md`, isolated Supabase boundary, tenant membership, approvals, no Production/client-data writes.
- Rollback: disable Preview storage/publish flag or revert only the implementation change.
- Production verification: protected Preview deployment matched to source commit, with tenant and route evidence.
- Visual fidelity: verify published website and portal on desktop and mobile, including required image presence/deduplication.

## Architecture

Reuse the existing pinned Supabase Preview store and signed tenant context. Persist EACP state in the private Preview schema with tenant-scoped RLS and optimistic concurrency. Route Factory website publication through the existing unified publish gate and store/read its durable website/portal state only through the Preview adapter. Keep Production and non-Preview behavior unchanged.

## Execution sequence

1. Preserve existing local edits and fast-forward the authoritative branch.
2. Verify the isolated persistence, auth, publish gate, portal routes, and existing tests.
3. Implement tenant-scoped durable EACP and website/published-site persistence without changing hosted data.
4. Wire authenticated Preview API/UI access and recovery while retaining approval gates.
5. Run isolated store, tenant, publishing, delivery, interrupted-worker, lint/type/build checks.
6. Execute two synthetic tenant flows and verify cross-tenant denial.
7. Push the verified implementation and use only the existing protected Preview deployment path.
8. Verify deployment source, health, routes, critical interactions, and visual/mobile acceptance; converge on any safe failure.

## Risk and rollback

- Primary risks: accidental Production/Airtable fallback, cross-tenant access, publication before Experience Director approval, and non-durable or non-recoverable worker state.
- Rollback trigger: any authorization/isolation regression, failed approval gate, persistence-boundary mismatch, or deployed acceptance failure.
- Rollback method: disable Preview-only feature configuration or revert the implementation commit; leave Production and existing data untouched.

## Production proof

No Production change is authorized. Protected Preview deployment and hosted acceptance evidence remain required for VERIFIED/DONE; record exact deployment/source identifiers and test results after execution.
