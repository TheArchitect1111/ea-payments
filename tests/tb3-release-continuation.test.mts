import assert from "node:assert/strict";
import { test } from "node:test";
import { GET } from "../app/api/chassis/[client]/contract/route";
import { isTb3ProductionLedgerTarget } from "../lib/tb3/paypal-database-config";
import { tb3DestinationTaxRule, tb3TaxCents, tb3TaxPolicy } from "../lib/tb3/paypal-tax";
import { reconcileTb3PaidNotices, tb3OrderNotificationSender } from "../lib/tb3/paypal-notifications";
import type { PayPalIntent, PayPalLedger } from "../lib/tb3/paypal-types";
import { tarrisConfig } from "../src/clients/tarris/chassis.config";
import { printfulUsdCents } from "../lib/tb3/fulfillment-approval";

test("TB3 chassis returns a contract-only price model in Preview and closes elsewhere", async () => {
  const previous = process.env.VERCEL_ENV;
  const request = new Request("https://example.test/api/chassis/tarris/contract");
  const params = (client: string) => ({ params: Promise.resolve({ client }) });
  try {
    process.env.VERCEL_ENV = "preview";
    const result = await GET(request, params("tarris"));
    assert.equal(result.status, 200);
    assert.equal(result.headers.get("cache-control"), "no-store");
    const model = await result.json();
    assert.equal(model.verificationType, "CONTRACT ONLY");
    assert.equal(model.productionEligible, false);
    assert.equal(model.cents, tarrisConfig.prices.tb3);
    assert.equal((await GET(request, params("amanda"))).status, 404);
    process.env.VERCEL_ENV = "production";
    assert.equal((await GET(request, params("tarris"))).status, 404);
  } finally {
    if (previous === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = previous;
  }
});

test("live ledger permits the verified project and restricted role only", () => {
  const project = "dwygvwnjjaennksddniu";
  const pooler = "aws-0-us-east-2.pooler.supabase.com";
  for (const address of [
    `postgresql://ea_merchant_api@db.${project}.supabase.co:5432/postgres`,
    `postgres://ea_merchant_api.${project}@${pooler}:5432/postgres`,
  ]) assert.equal(isTb3ProductionLedgerTarget(new URL(address)), true);
  for (const address of [
    `postgres://postgres@db.${project}.supabase.co/postgres`,
    `postgres://ea_merchant_api.other@${pooler}/postgres`,
    `postgres://ea_merchant_api.${project}@${pooler}/other`,
    `postgres://ea_merchant_api.${project}@fake.example/postgres`,
  ]) assert.equal(isTb3ProductionLedgerTarget(new URL(address)), false);
});

test("Printful amounts accept minor numeric representation noise and reject fractional cents", () => {
  assert.equal(printfulUsdCents(24.150000000000002), 2415);
  assert.equal(printfulUsdCents("24.15"), 2415);
  assert.equal(printfulUsdCents(24.151), null);
  assert.equal(printfulUsdCents("24.151"), null);
  assert.equal(printfulUsdCents(Infinity), null);
  assert.equal(printfulUsdCents(-1), null);
});

test("tax policy is approved, destination-specific and rounded once on integer cents", () => {
  const configured = {
    TB3_PAYPAL_TAX_POLICY_APPROVED: "true",
    TB3_PAYPAL_TAX_RULES: JSON.stringify({
      "AL:35401": { merchandiseRatePpm: 88_750, shippingRatePpm: 0 },
      "AL:35401-0001": { merchandiseRatePpm: 100_000, shippingRatePpm: 100_000 },
    }),
    TB3_PAYPAL_NO_TAX_STATES: "OR",
  };
  const policy = tb3TaxPolicy(configured);
  assert.equal(tb3TaxCents(tb3DestinationTaxRule(policy, "AL", "35401"), 3500, 500), 311);
  assert.equal(tb3TaxCents(tb3DestinationTaxRule(policy, "AL", "35401-0001"), 3500, 500), 400);
  assert.equal(tb3TaxCents(tb3DestinationTaxRule(policy, "OR", "97035"), 3500, 500), 0);
  assert.throws(() => tb3DestinationTaxRule(policy, "AL", "35405"), /Approved/);
  assert.equal(tb3TaxPolicy({ ...configured, TB3_PAYPAL_TAX_RULES: '{"AL:35401":{"merchandiseRatePpm":-1,"shippingRatePpm":0}}' }), null);
  assert.equal(tb3TaxPolicy({ ...configured, TB3_PAYPAL_TAX_POLICY_APPROVED: "false" }), null);
});

const capturedOrder: PayPalIntent = {
  id: "a".repeat(64), tenant: "tarris", mode: "live", merchantId: "TESTMERCHANT",
  createdAt: "2026-12-02T00:00:00Z", inputHash: "input", email: "buyer@example.test",
  recipient: { name: "Private Customer", address1: "Private address", city: "Tuscaloosa", state_code: "AL", country_code: "US", zip: "35401" },
  lines: [], subtotal: 3500, shipping: 400, tax: 300, shippingMethod: "FIXTURE", total: 4200,
  paypalId: "TESTPAYMENT", captureId: "TESTCAPTURE", state: "paid", fulfillment: "pending",
};

test("verified notices persist independently and retry only unaccepted messages within the provider window", async () => {
  let order = { ...capturedOrder };
  const ledger: PayPalLedger = {
    async lock(_id, action) { return action(order, async (next) => { order = next; }); },
    async find() { return order; },
    async list() { return [order]; },
  };
  const attempts: string[] = [];
  const clock = () => 120_000;
  await assert.rejects(reconcileTb3PaidNotices(ledger, order.id, async (recipient) => {
    attempts.push(recipient);
    if (recipient === "customer") throw Error("Fixture timeout");
  }, clock));
  assert.deepEqual(order.paymentNotices, { startedAt: clock(), operator: true });
  await reconcileTb3PaidNotices(ledger, order.id, async (recipient) => { attempts.push(recipient); }, clock);
  await reconcileTb3PaidNotices(ledger, order.id, async () => { assert.fail("Duplicate send"); }, clock);
  assert.deepEqual(attempts, ["customer", "operator", "customer"]);
  order = { ...capturedOrder, paymentNotices: { startedAt: 0 } };
  await reconcileTb3PaidNotices(ledger, order.id, async () => { assert.fail("Expired resend"); }, () => 24 * 60 * 60 * 1000);
  order = { ...capturedOrder, mode: "sandbox" };
  await reconcileTb3PaidNotices(ledger, order.id, async () => { assert.fail("Sandbox send"); }, clock);
});

test("order transport sends only configured payees with stable idempotency and no PII to operators", async () => {
  const requests: Request[] = [];
  const send = tb3OrderNotificationSender({
    TB3_ORDER_NOTIFICATIONS_ENABLED: "true", RESEND_API_KEY: "synthetic", RESEND_FROM_EMAIL: "from@example.test",
    TB3_ORDER_NOTIFICATION_EMAIL: "operator@example.test",
  }, async (url, init) => {
    requests.push(new Request(url, init));
    return Response.json({ id: "fixture-message" });
  });
  assert.ok(send);
  await send("customer", capturedOrder);
  await send("operator", capturedOrder);
  const [customer, operator] = requests;
  assert.equal(customer.headers.get("idempotency-key"), `tb3-paid/${capturedOrder.id}/customer`);
  assert.equal(operator.headers.get("idempotency-key"), `tb3-paid/${capturedOrder.id}/operator`);
  assert.match((await customer.json()).text, /\$42\.00 USD/);
  const copy = await operator.text();
  assert.match(copy, /operator@example\.test/);
  assert.doesNotMatch(copy, /Private Customer|Private address|buyer@example\.test/);
  await assert.rejects(send("customer", { ...capturedOrder, captureId: undefined }));
  assert.equal(requests.length, 2);
});
