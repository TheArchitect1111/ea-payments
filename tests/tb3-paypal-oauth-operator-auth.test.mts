import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { verifyTb3PayPalOAuthOperatorToken } from "../lib/tb3/paypal-oauth-operator-auth";

const token = "A".repeat(48) + "_strongOperatorSecret";
test("scoped operator authentication accepts only the exact configured secret", () => {
  assert.equal(verifyTb3PayPalOAuthOperatorToken(token, token), true);
  for (const supplied of [null, "", "short", token.toLowerCase(), token + "!", "B".repeat(180)]) {
    assert.equal(verifyTb3PayPalOAuthOperatorToken(supplied, token), false);
  }
  assert.equal(verifyTb3PayPalOAuthOperatorToken(token, undefined), false);
  assert.equal(verifyTb3PayPalOAuthOperatorToken(token, "short"), false);
});
test("OAuth operator credential can only reach read-only diagnostic under Production approval", () => {
  const route = readFileSync("app/api/tb3/paypal/oauth-diagnostic/route.ts", "utf8");
  const diagnostic = readFileSync("lib/tb3/paypal-oauth-diagnostic.ts", "utf8");
  assert.match(route, /process\.env\.VERCEL_ENV === "production"/);
  assert.match(route, /TB3_PAYPAL_OAUTH_DIAGNOSTIC_ENABLED === "true"/);
  assert.match(route, /verifyTb3PayPalOAuthOperatorToken/);
  assert.match(route, /requireAdminActionFromRequest\(request, "admin:manage"\)/);
  assert.match(diagnostic, /environment\(\) !== "production"/);
  assert.match(diagnostic, /enabled\(\) !== "true"/);
  assert.doesNotMatch(route, /TB3_PAYPAL_ENABLED\s*=/);
  assert.doesNotMatch(route, /\/v2\/checkout|\/orders|\/capture|\/refund/i);
});
