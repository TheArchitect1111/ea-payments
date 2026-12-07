# Stage 4 transactional EACP cutover gate

This is a release candidate, not a live migration. The existing EA/TB3 aliases and Airtable record are preserved.

## Acceptance

Run the branch-only GitHub Actions workflow. It provisions a disposable PostgreSQL service, installs the restricted schema, seeds a fictional version-1 snapshot, runs concurrent writers, verifies immutable history and denied deletes, runs Preview/storage/Principal regressions and builds the app. A green run is necessary, not sufficient, for live certification.

## Database and rollback boundary

- Provision a separately approved dedicated PostgreSQL database. Do not reuse AYF Sandbox, AYF Production, AYF Disaster Recovery, or EA People Production.
- Provision a dedicated `ea_eacp_runtime` LOGIN role with a strong credential and no elevated privileges. Apply `scripts/sql/eacp-transactional-bootstrap.sql` as a separate operator. Verify the runtime grants and TLS trust.
- Configure the **staged deployment only** with `EACP_PRODUCTION_STORAGE=postgres`, `EACP_PRODUCTION_DATABASE_URL`, `EACP_PRODUCTION_DATABASE_HOST`, and `EACP_PRODUCTION_DATABASE_CA_PEM`. Never log connection strings or certificates containing private keys. Leave `EACP_STORE_STAGE4_TEST=0`.
- Prepare a database-aware rollback deployment from the tested candidate with `EA_FACTORY_PRINCIPAL_LIVE_ENABLED=0` and the same transactional connection. Verify read/write behavior with a fictional isolated database first. The pre-migration Airtable-only deployment is NOT a valid rollback after new transactional writes.
- Before seeding, quiesce legacy launch writers (including older deployment URLs), obtain approval for the maintenance boundary, and confirm the original Airtable snapshot digest using `node scripts/migrate-eacp-transactional.mjs`. The script prints metadata only.
- Supply the expected digest, a separate migration-operator connection, and the explicit cutover confirmation specified in the script. Run `node scripts/migrate-eacp-transactional.mjs --seed`. The script refuses nonempty destinations, excluded project refs, and changed legacy snapshots. It commits both head and history atomically and leaves Airtable untouched.
- Verify the staged candidate reads the seeded snapshot with the restricted runtime role. Verify two independent writers cannot both commit from the same version. Verify the database-aware rollback build can read the latest committed version without restoring older data. Do not restore the old Airtable-only deployment to accept writes.
- Complete authenticated admin and independent approval, client delivery, visual review, and provider acceptance with fictional/authorized records and no real client mutation. Verify existing domains, rollback, monitoring and backups. Obtain explicit live-promotion authorization.

If any gate fails, stop promotion and retain the current live deployment. Do not bypass the admin or reviewer identity requirements, weaken deployment protection, or mark certification complete on the basis of unit tests.
