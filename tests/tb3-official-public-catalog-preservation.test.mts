import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

test("the public TB3 storefront retains the original 14 published products and local images", () => {
  const products = JSON.parse(readFileSync("public/tb3/merch/official-public-catalog.json", "utf8")) as Array<{
    id: string; name: string; color: string; price: number; image: string; status: string;
  }>;
  assert.equal(products.length, 14);
  assert.deepEqual(products.map((p) => p.price), [35,35,45,45,30,30,75,75,85,65,65,75,65,75]);
  assert.ok(products.some((p) => /cap/i.test(p.name)));
  assert.ok(products.some((p) => /premium/i.test(p.name)));
  assert.ok(products.some((p) => /red/i.test(p.name)));
  assert.ok(products.every((p) => p.status === "coming_soon"));
  assert.ok(products.every((p) => existsSync("public/" + p.image.replace(/^\//, ""))));
  assert.ok(products.every((p) => !("fourthwall_url" in p)));
});

test("public storefront and unapproved provider draft remain separate and checkout cannot open", () => {
  const page = readFileSync("app/tarris/page.tsx", "utf8");
  assert.match(page, /official-public-catalog\.json/);
  assert.match(page, /officialPublicMerch\.map/);
  assert.match(page, /Merchandise ordering coming soon/);
  assert.match(page, />COMING SOON<\/span>/);
  assert.doesNotMatch(page, /tb3MerchCatalog\.map/);
  const candidate = JSON.parse(readFileSync("public/tb3/merch/manifest.json", "utf8")) as Array<{
    id: string; status: string; fulfillmentMappingVerified: boolean;
  }>;
  assert.equal(candidate.length, 14);
  assert.ok(candidate.every((p) => p.status === "coming_soon"));
  assert.deepEqual(candidate.filter((p) => !p.fulfillmentMappingVerified).map((p) => p.id), ["tb3-official-duffel-black"]);
});
