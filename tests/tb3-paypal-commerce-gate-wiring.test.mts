import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("TB3 live Printful service declares a fail-closed top-level commerce gate", () => {
  const runtime = readFileSync("lib/tb3/paypal-runtime.ts", "utf8");
  const service = readFileSync("lib/tb3/paypal-service.ts", "utf8");
  assert.match(service, /if \(ports\.commerceEnabled\?\.\(\) !== true\)/);
  const live = runtime.split("const service = paypalService(config, {").at(-1);
  assert.ok(live, "live service must be configured");
  const beforeApproval = live.split("approval:")[0];
  assert.match(beforeApproval, /commerceEnabled:\s*\(\)\s*=>\s*process\.env\.TB3_PAYPAL_ENABLED\s*===\s*"true"\s*&&\s*process\.env\.VERCEL_ENV\s*===\s*"production"/);
  assert.match(service, /if \(config\.mode !== "live"\) throw Error\("Sandbox cannot access Printful"\)/);
});

test("TB3 live runtime remains dependent on fulfillment and tax approvals", () => {
  const runtime = readFileSync("lib/tb3/paypal-runtime.ts", "utf8");
  for (const flag of [
    "TB3_PRINTFUL_CATALOG_VERIFIED",
    "TB3_PRINTFUL_FUNDING_VERIFIED",
    "TB3_MERCH_DRAFT_FULFILLMENT_APPROVED",
    "TB3_PAYPAL_TAX_POLICY_APPROVED",
    "TB3_PAYPAL_NO_TAX_STATES",
  ]) assert.ok(runtime.includes(flag), "missing fail-closed gate " + flag);
});
