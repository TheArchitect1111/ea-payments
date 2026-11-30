import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { auditTb3PrintfulCatalog, type Tb3PrintfulSyncProduct } from "../lib/tb3/printful-catalog-audit";
import type { Tb3MerchProduct } from "../lib/tb3/merch-catalog";

const catalog: Tb3MerchProduct[] = [{
  id: "synthetic-tee", name: "Synthetic tee", price: 50, currency: "USD",
  color: "Black", image: "/synthetic.png", provider: "printful",
  printfulProductId: 123, status: "coming_soon", fulfillmentMappingVerified: false,
  variants: [
    { id: 1001, catalogVariantId: 2001, size: "S", price: 50 },
    { id: 1002, catalogVariantId: 2002, size: "M", price: 50 },
  ],
}];
const remote = (): Tb3PrintfulSyncProduct => ({
  sync_product: { id: 123 },
  sync_variants: [
    { id: 1001, variant_id: 2001, sku: "TEST-1", files: [{ id: 1 }] },
    { id: 1002, variant_id: 2002, sku: "TEST-2", files: [{ id: 2 }] },
  ],
});
const audit = (value: Tb3PrintfulSyncProduct | undefined) =>
  auditTb3PrintfulCatalog(catalog, value ? new Map([[123, value]]) : new Map());

test("correct Printful sync IDs and artwork pass without marking draft merch for sale", () => {
  const result = audit(remote());
  assert.deepEqual([
    result.productCount, result.expectedVariantCount, result.matchedVariantCount,
    result.verifiedVariantCount, result.verifiedProductCount, result.skuPresentCount,
    result.readyToReview,
  ], [1, 2, 2, 2, 1, 2, true]);
  assert.equal(catalog[0]!.status, "coming_soon");
  assert.equal(catalog[0]!.fulfillmentMappingVerified, false);
});

test("missing product, variant mismatch, duplicate remote, missing artwork and restricted status all fail closed", () => {
  assert.equal(audit(undefined).readyToReview, false);
  for (const mutation of [
    (v: Tb3PrintfulSyncProduct) => { v.sync_product!.id = 9; },
    (v: Tb3PrintfulSyncProduct) => { v.sync_variants![0]!.variant_id = 999; },
    (v: Tb3PrintfulSyncProduct) => { v.sync_variants!.push({ ...v.sync_variants![0]! }); },
    (v: Tb3PrintfulSyncProduct) => { v.sync_variants![0]!.files = []; },
    (v: Tb3PrintfulSyncProduct) => { v.sync_variants![0]!.sku = ""; },
    (v: Tb3PrintfulSyncProduct) => { v.sync_variants![0]!.is_ignored = true; },
    (v: Tb3PrintfulSyncProduct) => { v.sync_variants![0]!.availability_status = "temporary_out_of_stock"; },
  ]) {
    const value = remote(); mutation(value);
    assert.equal(audit(value).readyToReview, false);
  }
});

test("catalog audit endpoint never operates in Production or submits any orders", () => {
  const route = readFileSync("app/api/tb3/printful/catalog-audit/route.ts", "utf8");
  assert.match(route, /VERCEL_ENV !== "preview"/);
  assert.match(route, /release\/tb3-independent-blockers-20261130/);
  assert.match(route, /verifyTb3PrintfulDiagnosticToken/);
  assert.match(route, /authorize\(request, false\)/);
  assert.match(route, /method: "GET"/);
  assert.doesNotMatch(route, /export\s+(?:async\s+)?function\s+POST|export\s+const\s+POST|\/orders|\/confirm|TB3_PAYPAL_ENABLED\s*=/);
});

test("canonical local restricted availability takes precedence over remote stock state", () => {
  const restricted = structuredClone(catalog);
  restricted[0]!.variants[0]!.availabilityStatus = "temporary_out_of_stock";
  const result = auditTb3PrintfulCatalog(restricted, new Map([[123, remote()]]));
  assert.equal(result.readyToReview, false);
  assert.equal(result.verifiedVariantCount, 1);
  assert.equal(result.products[0]!.issues.includes("locally_restricted_variant:1001"), true);
});
