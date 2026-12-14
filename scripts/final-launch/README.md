# Final launch evidence verifier candidate

This is a fail-closed evidence validation component, not hosted acceptance or a production certificate. The existing protected deployment and production gate remain untouched. See issue #646.

The verifier expects an independently reviewed and Ed25519-signed manifest and hashed raw evidence files, plus trusted release pins and a trusted public key configured outside the bundle. Required cells: 46 module/tenant, two client, six commercial/tenant and one shared recovery. A local or pending result fails. Test fixtures deliberately use fictional signatures and proof; they are not launch evidence. The verifier checks integrity and coverage, not the truth of the reviewer's claims. An authorized independent reviewer must inspect actual traces, provider receipts and browser evidence before signing, and their key must be provisioned through approved release controls. No production workflow uses this candidate yet.

Run tests: node scripts/final-launch/test-operational-evidence.mjs

Before integration: review this design against the existing certification policy, establish trusted reviewer key provisioning, implement and execute real hosted evidence producers for the outstanding cells, and independently review all evidence. Keep the existing production hold intact until that work and explicit owner authorization are complete.
