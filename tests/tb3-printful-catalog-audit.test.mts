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
  sync_product: { id: 123, name: "Synthetic tee" },
  sync_variants: [
    { id: 1001, variant_id: 2001, name: "Synthetic tee / Black / S", retail_price: "50.00", currency: "USD", sku: "", availability_status: "active", files: [{ type: "default" }, { type: "preview" }] },
    { id: 1002, variant_id: 2002, name: "Synthetic tee / Black / M", retail_price: "50.00", currency: "USD", sku: "", availability_status: "active", files: [{ type: "default" }, { type: "preview" }] },
  ],
});
const audit = (value: Tb3PrintfulSyncProduct | undefined) =>
  auditTb3PrintfulCatalog(catalog, value ? new Map([[123, value]]) : new Map());

test("exact sync mappings, color, size, retail, artwork pass even if Printful omits optional SKU", () => {
  const result = audit(remote());
  assert.deepEqual([
    result.productCount, result.expectedVariantCount, result.matchedVariantCount,
    result.verifiedVariantCount, result.verifiedProductCount, result.skuPresentCount,
    result.restrictedVariantCount, result.readyToReview,
  ], [1, 2, 2, 2, 1, 0, 0, true]);
  assert.equal(catalog[0]!.status, "coming_soon");
  assert.equal(catalog[0]!.fulfillmentMappingVerified, false);
});

test("missing/extra product variant, wrong identity, color, size, retail, or missing print artwork fail closed", () => {
  assert.equal(audit(undefined).readyToReview, false);
  for (const mutation of [
    (v: Tb3PrintfulSyncProduct) => { v.sync_product!.id = 9; },
    (v: Tb3PrintfulSyncProduct) => { v.sync_product!.name = "Some other product"; },
    (v: Tb3PrintfulSyncProduct) => { v.sync_variants![0]!.variant_id = 999; },
    (v: Tb3PrintfulSyncProduct) => { v.sync_variants!.push({ ...v.sync_variants![0]! }); },
    (v: Tb3PrintfulSyncProduct) => { v.sync_variants![0]!.name = "Synthetic tee / White / S"; },
    (v: Tb3PrintfulSyncProduct) => { v.sync_variants![0]!.name = "Synthetic tee / Black / L"; },
    (v: Tb3PrintfulSyncProduct) => { v.sync_variants![0]!.retail_price = "49.00"; },
    (v: Tb3PrintfulSyncProduct) => { v.sync_variants![0]!.currency = "CAD"; },
    (v: Tb3PrintfulSyncProduct) => { v.sync_variants![0]!.files = [{ type: "preview" }]; },
    (v: Tb3PrintfulSyncProduct) => { v.sync_variants![0]!.files = []; },
    (v: Tb3PrintfulSyncProduct) => { v.sync_variants![0]!.is_ignored = true; },
    (v: Tb3PrintfulSyncProduct) => { v.sync_variants![0]!.availability_status = "temporary_out_of_stock"; },
  ]) {
    const value = remote(); mutation(value);
    assert.equal(audit(value).readyToReview, false);
  }
});

test("restricted inventory remains mapped, but cannot be sold under local stock rules", () => {
  const restricted = structuredClone(catalog);
  restricted[0]!.variants[0]!.availabilityStatus = "temporary_out_of_stock";
  const provider = remote();
  provider.sync_variants![0]!.availability_status = "temporary_out_of_stock";
  const result = auditTb3PrintfulCatalog(restricted, new Map([[123, provider]]));
  assert.equal(result.readyToReview, true);
  assert.equal(result.verifiedVariantCount, 2);
  assert.equal(result.restrictedVariantCount, 1);
  assert.equal(result.products[0]!.issues.length, 0);
});

test("TB3 duffel 'Black' local listing must not be marked mapped if Printful variant says White", () => {
  const duffel = structuredClone(catalog);
  duffel[0]!.color = "Black";
  duffel[0]!.variants = [{ id: 1001, catalogVariantId: 2001, size: "One size", price: 50 }];
  const provider = remote();
  provider.sync_variants = [{ id: 1001, variant_id: 2001,
    name: "Synthetic tee / White / One size", retail_price: "50.00", currency: "USD",
    files: [{ type: "default" }, { type: "preview" }] }];
  const result = auditTb3PrintfulCatalog(duffel, new Map([[123, provider]]));
  assert.equal(result.readyToReview, false);
  assert.deepEqual(result.products[0]!.issues, ["provider_color_mismatch:1001"]);
});

test("catalog audit endpoint is Preview-only, credential-gated, GET-only", () => {
  const route = readFileSync("app/api/tb3/printful/catalog-audit/route.ts", "utf8");
  assert.match(route, /VERCEL_ENV !== "preview"/);
  assert.match(route, /release\/tb3-independent-blockers-20261130/);
  assert.match(route, /verifyTb3PrintfulDiagnosticToken/);
  assert.match(route, /authorize\(request, false\)/);
  assert.match(route, /method: "GET"/);
  assert.doesNotMatch(route, /export\s+(?:async\s+)?function\s+POST|export\s+const\s+POST|\/orders|\/confirm|TB3_PAYPAL_ENABLED\s*=/);
});

test("build-time provider audit cannot run in Production and never sends orders or secrets to logs", () => {
  const script = readFileSync("scripts/tb3-printful-preview-build-audit.mts", "utf8");
  assert.match(script, /process\.env\.VERCEL_ENV !== "preview"/);
  assert.match(script, /process\.env\.VERCEL_GIT_COMMIT_REF !== BRANCH/);
  assert.match(script, /method: "GET"/);
  assert.doesNotMatch(script, /method: "POST"|\/orders|\/confirm/);
  assert.doesNotMatch(script, /console\.log\(.*credential|print\(.*credential/);
});

test("live-verified catalog preserves Coming Soon and quarantines the provider color-mismatched duffel", () => {
  const manifest = JSON.parse(readFileSync("public/tb3/merch/manifest.json", "utf8")) as Tb3MerchProduct[];
  assert.equal(manifest.length, 14);
  assert.equal(manifest.reduce((sum, p) => sum + p.variants.length, 0), 82);
  assert.equal(manifest.filter((p) => p.fulfillmentMappingVerified === true).length, 13);
  assert.deepEqual(manifest.filter((p) => p.fulfillmentMappingVerified !== true).map((p) => p.id), ["tb3-official-duffel-black"]);
  assert.ok(manifest.every((p) => p.status === "coming_soon"));
  assert.equal(manifest.flatMap((p) => p.variants).filter((v) => v.availabilityStatus === "temporary_out_of_stock").length, 2);
});
