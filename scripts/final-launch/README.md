# Final launch evidence verifier candidate

This is a fail-closed evidence validation component, not hosted acceptance or a production certificate. The protected deployment and unconditional production hold remain intact. See issue #646.

The verifier expects an independently reviewed and Ed25519-signed manifest and hashed raw evidence files, plus trusted release pins and a trusted public key configured outside the bundle. Required cells: 46 module/tenant, two client, six commercial/tenant and one shared recovery. A local or pending result fails. Test fixtures deliberately use fictional signatures and proof; they are not launch evidence. The verifier checks integrity and coverage, not the truth of the reviewer's claims. An authorized independent reviewer must inspect actual traces, provider receipts and browser evidence before signing, and their key must be provisioned through approved release controls. The candidate gate requires the read-only operational-evidence job before promotion. A successful check cannot release the hold.

Run tests: node scripts/final-launch/test-operational-evidence.mjs

Before use: review this design against the existing certification policy, establish trusted reviewer key provisioning, implement and execute real hosted evidence producers for the outstanding cells, and independently review all evidence. Keep the existing production hold intact until that work and explicit owner authorization are complete.

The candidate expects a restricted GitHub Actions run selected by EA_EVIDENCE_RUN_ID with one artifact named ea-operational-<full checkout SHA> containing manifest.json, manifest.sig and raw files at the bundle root. Only synthetic, redacted evidence belongs there. The EA_EVIDENCE_* variables in the gate are independently controlled pins. Never derive them from the artifact. Supply an SPKI PEM public key only. A different checkout cannot reuse an older release signature.

## Existing client sessions only

Run node scripts/final-launch/client-acceptance.mjs with Playwright and Chrome on the authorized Windows host. It targets only the published 512dfb84 deployment in issue #646. Both dedicated profiles under %LOCALAPPDATA%/EA/FactoryPreviewProfiles/<immutable host>/{alpha,beta}-client must already have active client and deployment access. No interactive login or protection override is attempted. Exit 2 means incomplete. Review client-acceptance.json in the printed run directory for per-tenant results. Preserve successful cells and their referenced JSON files for independent review. Screenshot digests are recorded without saving document images. These unsigned observations cannot authorize promotion or certify a different commit.
