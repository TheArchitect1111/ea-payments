import { test } from "node:test";
import assert from "node:assert/strict";
import { tb3MerchCatalog, isTb3ProductPurchaseReady } from "../lib/tb3/merch-catalog";
import { resolveTb3Cart } from "../lib/tb3/merch-cart";

test("two verified temporary Printful stock restrictions are persisted on exact products and sizes", () => {
  const restricted = tb3MerchCatalog.flatMap(product =>
    product.variants
      .filter(variant => variant.availabilityStatus === "temporary_out_of_stock")
      .map(variant => ({ name: product.name, size: variant.size, id: variant.id })),
  );
  assert.deepEqual(restricted, [
    { name: "TB3 Signature Tee - White", size: "XS", id: 5593588484 },
    { name: "TB3 Official Tee - White", size: "XS", id: 5593590082 },
  ]);
});

test("restricted variants remain unpurchasable even if parent product is approved in the future", () => {
  for (const original of tb3MerchCatalog) {
    const restricted = original.variants.filter(v => v.availabilityStatus === "temporary_out_of_stock");
    if (!restricted.length) continue;
    const hypotheticalApproved = { ...original, status: "available", fulfillmentMappingVerified: true };
    for (const variant of restricted) {
      assert.equal(isTb3ProductPurchaseReady(hypotheticalApproved, variant), false);
      assert.equal(isTb3ProductPurchaseReady(hypotheticalApproved), true);
    }
    for (const variant of original.variants.filter(v => !v.availabilityStatus)) {
      assert.equal(isTb3ProductPurchaseReady(hypotheticalApproved, variant), true);
    }
    // A variant not belonging to this product may never be approved by proxy.
    const other = tb3MerchCatalog.find(p => p.id !== original.id)!;
    assert.equal(isTb3ProductPurchaseReady(hypotheticalApproved, other.variants[0]), false);
  }
});

test("all 14 storefront products remain not approved for actual purchase", () => {
  assert.equal(tb3MerchCatalog.length, 14);
  assert.equal(tb3MerchCatalog.every(product =>
    product.status === "coming_soon" &&
    !isTb3ProductPurchaseReady(product)), true);
  assert.equal(tb3MerchCatalog.filter(product => product.fulfillmentMappingVerified).length, 13);
  assert.deepEqual(tb3MerchCatalog.filter(product => !product.fulfillmentMappingVerified).map(product => product.id), ["tb3-official-duffel-black"]);
  assert.throws(() => resolveTb3Cart([{ variantId: 5593588484, quantity: 1 }]), /mapping is not verified/);
  assert.throws(() => resolveTb3Cart([{ variantId: 5593590082, quantity: 1 }]), /mapping is not verified/);
});
