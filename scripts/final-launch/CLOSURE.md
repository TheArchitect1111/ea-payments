# EA Principal | Preview closure

Run from the repository root with Node 24. Issue 646 is the first contract.
The generic graph, bounded retry, checkpoint and exception grouping live in
lib/ea-principal/closure.mjs. Other products must supply their own scope, input
lists, roles, providers and independent verifier. No other product is certified here.

    node scripts/final-launch/run-closure.mjs
    node scripts/final-launch/run-closure.mjs --resume
    node scripts/final-launch/run-closure.mjs --bundle /approved/bundle --trusted-key /trusted/reviewer.pem

The default exits 2 on HOLD and 1 on a failed source check. The read-only CI
audit uses --plan so a valid HOLD report is a successful audit. Consult
artifacts/ea-646/decision.json for the decision. No mode deploys or promotes.
The separate production gate still requires the complete independent proof and retains its hold.

## Run 2

Only the four isolated, dependency-free Node suites from Actions 49324553357
can reuse that successful baseline. Git history, exact file contents, repository
and runtime are checked. Unknown changes cause conservative execution. The
closure contract is evaluated on every CI run. The CI workflow also recovers a successful ancestor audit checkpoint via GitHub Actions, matches source fingerprints and exact tracked inputs, and retains only unchanged passing source groups. It never uses source checkpoints to mark hosted cells. Missing, expired, unknown-change or incompatible receipts cause conservative execution. Local --resume accepts local
source check results for an unchanged checkout and runtime. Never use a local
checkpoint to establish a hosted pass. CI starts clean and ignores local checkpoints.
Missing, altered or untrusted operational proofs never count. The published
delivery snapshot records context only and does not substitute for a session.

## Run 4

Review the grouped exceptions and per-cell missing checks in decision.json.
The execution adapter runs the registered source tests independently and
processes externally supplied hosted evidence. It does not issue customer
transactions or grant access. Retry is restricted to explicitly safe transient
tasks, once. Failed dependencies block only their dependents.
The hosted producers for the remaining application routes are still needed.

The release pins in config/closure/ea-646.json are the original protected
checkout and replacement deployment, separate from the workflow runner.
Keep evidence from another deployment historical. Use an independently
reviewed cumulative manifest for that exact deployment. A signed subset
uses the existing manifest schema with only completed cells or checks.
Retain each original path, digest, trace and completion time. A reviewer must
verify the actual operations before signing the updated cumulative manifest.
An invalid bundle is rejected as a whole. Unsigned client JSON is for review
only. Source fixtures and the database snapshot never generate signatures.
The production verifier still enforces exact full coverage. Only the read-only
audit accepts subsets for planning. Audit configuration reuses EA_EVIDENCE_RUN_ID
and EA_EVIDENCE_PUBLIC_KEY from release controls. Keep private signing keys outside CI.

The routeRole field is the catalog's minimum routing role. Verify the actual
action role before exercising a feature. A guest or viewer cannot stand in for
a staff or owner operation. Synthetic clients, designated provider sandboxes,
cleanup and explicit authorization remain required.

## Actual hosted observations

The CI audit now executes a bounded, credential-free request to the exact protected Preview. It records only HTTP status and protection classification, not a session or a certification pass. Run on the authorized Windows host with existing dedicated tenant portal sessions:

    node scripts/final-launch/hosted-observations.mjs --existing-sessions --decision artifacts/ea-646/decision.json

The adapter uses all 23 registry routes, the actual portal realm, minimum roles, exact release identity, module-specific visible markers and both viewports. No sign-in, credential export, writes, third-party requests, provider calls or production access are initiated. It retains partial observations, but they carry zero certification credit until independently reviewed. A delivery client session is not interchangeable with a portal session. Business lifecycle, cross-tenant denial, second-session persistence and provider checks still require the corresponding real producers.

The protected read-only CI producer replaces the already completed anonymous admission probe. It uses only the existing configured Vercel automation credential, gated by the existing certification variable and exact authorized Preview origin, commit and deployment. It records actual build identity, storage readiness, sandbox provider diagnostics, anonymous application denials and synthetic SVG rendering. It does not mint EA sessions, alter deployment protection, publish, create charges or follow redirects. All results remain unsigned observations; a missing credential blocks this lane without changing authorization. QR SVG generation is not proof of decoding or tenant lifecycle.

## Separate machine readback authorization (review candidate; not enabled)

The preparation workload's database role does not meet the viewer minimum for readDelivery. The candidate adds a separate readback workflow identity with a distinct OIDC audience and explicit opt-in, fixed synthetic project IDs, GET-only policy and a distinct database viewer actor per tenant. It retains protected-branch, exact commit, issuer, repository, workflow, push event and environment checks. No human cookies, MFA changes or credential reuse. The original preparation workflow now requires explicit preparation authorization and is mutually exclusive with readback; do not enable it for the published fixtures.

Before activating on an approved protected candidate: provision only the two named synthetic viewer actors (ea-factory-preview-alpha-readback@ea.invalid and ea-factory-preview-beta-readback@ea.invalid) in their respective AYF Sandbox organizations, review the changed authorization code, set branch-scoped EA_FACTORY_PREVIEW_READBACK_CLIENTS=alpha,beta and repository EA_WORKLOAD_READBACK_ENABLED=true, leave EA_WORKLOAD_PREPARATION_ENABLED off, then authorize the protected release push. No grant or configuration has been made by this source change. Keep the frozen release evidence historical. A machine readback is not a human MFA or browser-rendering pass and does not grant production approval. The remaining portal module operations require their own scoped producers.

The independent QR observation decodes the protected release's actual 720×720 PNG using the system ZBar decoder. It requires the retained exact-release preflight, uses only a reserved synthetic URL, retains PNG and SHA-256, and does not navigate to the destination. Successful exact-release observations are retained on subsequent audits; QR generation/decoding does not establish authenticated tenant lifecycle or branded logo overlay.
