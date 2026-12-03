import { Client } from "pg";
import { isTb3ProductionLedgerTarget, paypalDatabaseUrl } from "../lib/tb3/paypal-database-config";

async function verify() {
  const url = new URL(paypalDatabaseUrl() ?? "");
  if (!isTb3ProductionLedgerTarget(url) || url.searchParams.get("sslmode") === "disable")
    throw Error("Wrong database target");
  for (const key of ["sslmode", "sslrootcert", "sslcert", "sslkey"]) url.searchParams.delete(key);
  const ca = process.env.TB3_PAYPAL_DATABASE_CA_PEM || process.env.EA_MERCHANT_DB_CA_PEM;
  const client = new Client({
    connectionString: url.toString(),
    ssl: { rejectUnauthorized: true, ...(ca ? { ca } : {}) },
    connectionTimeoutMillis: 5000,
    query_timeout: 8000,
  });
  await client.connect();
  try {
    await client.query("begin read only");
    const { rows: [access] } = await client.query(`
      select current_user as login, c.relrowsecurity and c.relforcerowsecurity as rls,
        has_table_privilege(c.oid, 'SELECT') and has_table_privilege(c.oid, 'INSERT') and
          has_table_privilege(c.oid, 'UPDATE') and not has_table_privilege(c.oid, 'DELETE') as ledger_grants,
        not has_table_privilege('anon', c.oid, 'SELECT') and
          not has_table_privilege('authenticated', c.oid, 'SELECT') as no_public_reads,
        not r.rolsuper and not r.rolbypassrls and not r.rolcreaterole as restricted
      from pg_class c cross join pg_roles r
      where c.oid = 'public.tb3_paypal_orders'::regclass and r.rolname = current_user
    `);
    if (!access || !["ea_merchant_api", "tb3_paypal_api"].includes(access.login) ||
        !access.rls || !access.ledger_grants || !access.no_public_reads || !access.restricted)
      throw Error("Unexpected ledger privileges");
    await client.query("select 1 from public.tb3_paypal_orders where tenant_slug = 'tarris' limit 1");
    await client.query("rollback");
    console.log("TB3_LEDGER_READ_ONLY verified TLS, restricted role, RLS and ledger SELECT");
  } finally {
    await client.end();
  }
}

await verify().catch((error: unknown) => {
  const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
  console.error("TB3_LEDGER_READ_ONLY failed", /^[A-Z0-9_]{1,40}$/.test(code) ? code : "UNVERIFIED");
  process.exitCode = 1;
});
