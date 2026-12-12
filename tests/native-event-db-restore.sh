#!/usr/bin/env bash
set -euo pipefail
test "${PGDATABASE:-}" = events_fixture
backup=$(mktemp)
trap 'rm -f "$backup"' EXIT
# CI ephemeral cluster only. No production database connection is used.
pg_dump --format=custom --schema=ea_events --file="$backup"
createdb events_restore_fixture
pg_restore --exit-on-error --dbname=events_restore_fixture "$backup"
query="SELECT md5(string_agg(tenant_id||':'||event_id||':'||version||':'||state::text,'|' ORDER BY tenant_id,event_id)) FROM ea_events.event_state;"
before=$(psql -X -At -v ON_ERROR_STOP=1 -c "$query")
after=$(psql -X -At -v ON_ERROR_STOP=1 -d events_restore_fixture -c "$query")
test -n "$before"
test "$before" = "$after"
refs="SELECT md5(string_agg(merchant||':'||reference||':'||tenant_id||':'||event_id||':'||order_id,'|' ORDER BY merchant,reference)) FROM ea_events.payment_reference;"
test "$(psql -X -At -v ON_ERROR_STOP=1 -c "$refs")" = "$(psql -X -At -v ON_ERROR_STOP=1 -d events_restore_fixture -c "$refs")"
denial=$(psql -X -At -q -v ON_ERROR_STOP=1 -d events_restore_fixture -c "SET ROLE ea_events_runtime; SET request.jwt.claims = '{\"ea_tenant\":\"rest-tenant\",\"ea_event\":\"rest-event\"}'; SELECT count(*) FROM ea_events.event_state WHERE tenant_id='rest-other';")
test "$denial" = 0
echo 'PASS: isolated PostgreSQL restore, exact state and payment registry integrity, restored RLS'
