# EA Skills & Memory — isolated engineering closeout
Date: 2026-12-16 UTC. Status: three pilot runs passed; no production authorization.

## Evidence
- Run 1: https://github.com/TheArchitect1111/ea-payments/actions/runs/49724643300
- Run 2: https://github.com/TheArchitect1111/ea-payments/actions/runs/49726534578
- Run 3: https://github.com/TheArchitect1111/ea-payments/actions/runs/49727035350 (job 153183929400, conclusion success; final security/outage checks logged at 05:32:43–44 UTC)
- Certified test candidate: b312b8d11b88e12d697daae16d19dba545f25fee
- Storefront release branch verified unchanged: e78f3bd6153eb9183a4bcc3e32aa83e9a9f99ade
- Upstream source revisions and licenses: experiments/ea-skills-memory/upstream.json.

## Observed results
Factory ProjectContext and WebsiteBuilder existing regression suites passed. Actual pinned AgentMemory built on a disposable runner. Separate synthetic worker processes saved and recovered an authenticated checkpoint after a service restart. Idempotent replay, conflicting replay denial, read-only permissions, invalid credential denial, cross-team and cross-project isolation, credential revocation and fail-closed memory outage checks passed. Canonical fixture and review gates stayed intact.

Run 2 metrics, reproduced in Run 3: initialBuilderCalls=1; resumedBuilderCalls=0; naiveRestartBuilderCalls=1; nativeCanonicalResumeBuilderCalls=0; duplicateDeliverables=0; criteriaVerified=2; approvalGranted=false.

## Adoption recommendation (not authorization)
Retain the EA completion skill as an engineering pilot for compatible agents. Its methodology uses existing Factory work orders, acceptance criteria and review gates. Do not replace native Factory recovery, canonical project records or EACP. Keep AgentMemory as an optional context/retrieval layer in isolated engineering only. It did not outperform native canonical recovery in this test. A permanently hosted service is not justified yet. Do not import client records, credentials, global hooks, production routes or paid hosting.

## Limitations and remaining gate
The tested deliverable is a structured website artifact, not a rendered customer website. Workers were deterministic scripts, not live AI agents. The outage test established fail-closed behavior, not restoration from a destroyed volume. The tests were automated engineering tests, not independent human release certification. No model-cost or time-saving advantage was measured. No persistent EA-wide service or runtime connection to the live Agent Manager was deployed.

The next operational evaluation, after the storefront launch priority permits, is a paired live-agent handoff on a bounded internal work order using the same canonical evidence and budget, with and without memory retrieval. Measure owner interventions, duplicate actions, completion correctness, elapsed time and model usage; require independent review before any broader adoption. If the added memory layer does not demonstrate incremental value, retain EA native recovery and the adapted skills alone.

No user input is required to close the isolated pilot. Production deployment requires separate authorization and remains out of scope.
