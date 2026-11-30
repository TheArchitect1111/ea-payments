import { test } from "node:test";
import assert from "node:assert/strict";
import { createTb3PayPalOAuthDiagnostic } from "../lib/tb3/paypal-oauth-diagnostic";

const config = { mode: "live" as const, clientId: "test-client", secret: "synthetic-test-secret" };

function harness(options: { environment?: string; enabled?: string; configured?: boolean; status?: number; reject?: boolean } = {}) {
  let requests = 0;
  let tokenEndpoint = "";
  let requestMethod = "";
  let requestAuthorization = "";
  let requestBody = "";
  const diagnostic = createTb3PayPalOAuthDiagnostic({
    environment: () => options.environment ?? "production",
    enabled: () => options.enabled ?? "true",
    config: () => options.configured === false ? null : config,
    fetcher: (async (url: string | URL | Request, init?: RequestInit) => {
      requests++;
      tokenEndpoint = String(url);
      requestMethod = init?.method ?? "";
      requestAuthorization = new Headers(init?.headers).get("Authorization") ?? "";
      requestBody = String(init?.body ?? "");
      if (options.reject) throw Error("synthetic transport outage");
      return new Response("synthetic, non-credential response", { status: options.status ?? 200 });
    }) as typeof fetch,
  });
  return { diagnostic, inspection: () => ({ requests, tokenEndpoint, requestMethod, requestAuthorization, requestBody }) };
}

test("OAuth diagnostic fails closed outside approved Production mode", async () => {
  for (const input of [
    { environment: "preview" },
    { environment: "development" },
    { enabled: "false" },
    { configured: false },
  ]) {
    const h = harness(input);
    const result = await h.diagnostic();
    assert.equal(result.status, "BLOCKED");
    assert.equal(h.inspection().requests, 0, "blocked diagnostic never contacts PayPal");
  }
});

test("OAuth diagnostic uses only live PayPal token endpoint and never captures an order", async () => {
  const h = harness();
  assert.deepEqual(await h.diagnostic(), { status: "PASS", httpStatus: 200, errorCategory: "NONE" });
  const request = h.inspection();
  assert.equal(request.requests, 1);
  assert.equal(request.tokenEndpoint, "https://api-m.paypal.com/v1/oauth2/token");
  assert.equal(request.requestMethod, "POST");
  assert.equal(request.requestBody, "grant_type=client_credentials");
  assert.equal(request.requestAuthorization, "Basic " + Buffer.from("test-client:synthetic-test-secret").toString("base64"));
});

test("OAuth diagnostic classifies invalid client credentials without returning secrets or response body", async () => {
  const h = harness({ status: 401 });
  const result = await h.diagnostic();
  assert.deepEqual(result, { status: "FAIL", httpStatus: 401, errorCategory: "INVALID_CLIENT_CREDENTIALS" });
  assert.doesNotMatch(JSON.stringify(result), /synthetic-test-secret|synthetic, non-credential response/);
});

test("OAuth diagnostic sanitizes other provider errors and transport outages", async () => {
  assert.deepEqual(await harness({ status: 503 }).diagnostic(), { status: "FAIL", httpStatus: 503, errorCategory: "OAUTH_REJECTED" });
  assert.deepEqual(await harness({ reject: true }).diagnostic(), { status: "FAIL", httpStatus: 0, errorCategory: "OAUTH_UNAVAILABLE" });
});
