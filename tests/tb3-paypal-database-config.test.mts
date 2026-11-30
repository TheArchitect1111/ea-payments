import { strict as assert } from "node:assert";
import { test } from "node:test";
import { paypalDatabaseUrl } from "../lib/tb3/paypal-database-config";

const live = "postgresql://ea_merchant_api:example@db.dwygvwnjjaennksddniu.supabase.co:5432/postgres?sslmode=require";
const sandbox = "postgresql://ea_merchant_api:example@db.jkoasrnjlehjziynxfrn.supabase.co:5432/postgres?sslmode=require";

test("TB3 live ledger prefers explicitly scoped TB3 URL over shared merchant URL", () => {
  assert.equal(paypalDatabaseUrl({ TB3_PAYPAL_ENV: "live", TB3_PAYPAL_DATABASE_URL: live, EA_MERCHANT_DATABASE_URL: sandbox }), live);
});
test("TB3 live ledger supports explicitly configured shared merchant URL", () => {
  assert.equal(paypalDatabaseUrl({ TB3_PAYPAL_ENV: "live", EA_MERCHANT_DATABASE_URL: live }), live);
});
test("TB3 production has no implicit or sandbox database fallback", () => {
  assert.equal(paypalDatabaseUrl({ TB3_PAYPAL_ENV: "live", TB3_PAYPAL_SANDBOX_DATABASE_URL: sandbox }), undefined);
});
test("TB3 sandbox is unavailable without its dedicated sandbox URL", () => {
  assert.equal(paypalDatabaseUrl({ TB3_PAYPAL_ENV: "sandbox", TB3_PAYPAL_DATABASE_URL: live }), undefined);
});
test("TB3 sandbox refuses a URL identical to configured live target", () => {
  assert.equal(paypalDatabaseUrl({ TB3_PAYPAL_ENV: "sandbox", TB3_PAYPAL_SANDBOX_DATABASE_URL: live, TB3_PAYPAL_DATABASE_URL: live }), undefined);
});
test("TB3 sandbox refuses a pooler URL targeting same instance as live", () => {
  const a = "postgresql://ea_merchant_api.jkoasrnjlehjziynxfrn:secret@aws-0-us-east-1.pooler.supabase.com:6543/postgres";
  assert.equal(paypalDatabaseUrl({ TB3_PAYPAL_ENV: "sandbox", TB3_PAYPAL_SANDBOX_DATABASE_URL: a, EA_MERCHANT_DATABASE_URL: a }), undefined);
});
test("TB3 sandbox rejects malformed connection URLs", () => {
  assert.equal(paypalDatabaseUrl({ TB3_PAYPAL_ENV: "sandbox", TB3_PAYPAL_SANDBOX_DATABASE_URL: "not-a-url" }), undefined);
});
test("TB3 sandbox accepts separate sandbox instance only", () => {
  assert.equal(paypalDatabaseUrl({ TB3_PAYPAL_ENV: "sandbox", TB3_PAYPAL_SANDBOX_DATABASE_URL: sandbox, TB3_PAYPAL_DATABASE_URL: live }), sandbox);
});
