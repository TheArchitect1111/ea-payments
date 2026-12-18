# Local persistence certification

Synthetic development test harness only. Do not import into application runtime, deploy as a cloud database, or use real customer data. Uses Node 22.16.0 experimental node:sqlite. Actual local database verification on SQLite 3.49.1: 16 assertions passed, including tenant scope, separate connections with conflicting revisions, replay, reopening and backup restoration. This is not proof of Supabase permissions, hosted persistence, Stripe connectivity, or full system backup.

Run: node scripts/class-brick-local/test-sqlite-store.mjs

SHA-256 of locally executed source files:
- sqlite-store.mjs: 1b12a5e489a101406bb63b84916c504f6ddc57f8b310fb42a4a5e98ea752ac72
- test-sqlite-store.mjs: 19d8e02d2c5b9e42d0ace069c3286941c849a3c5853389630bed3e88f641c773

Hosted Academy database remains unprovisioned. Do not use existing AYF/Mastery databases or incur cloud costs without approval.
