import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

test("TB3 storefront uses approved Printful catalog of 14 products, not deprecated legacy merch", () => {
  const products = JSON.parse(readFileSync("public/tb3/merch/manifest.json", "utf8")) as Array<{
    id: string; name: string; provider: string; printfulProductId: number; image: string;
    status: string; fulfillmentMappingVerified: boolean; variants: Array<{ id: number }>;
  }>;
  assert.equal(products.length, 14);
  assert.equal(products.reduce((n, p) => n + p.variants.length, 0), 82);
  assert.ok(products.every(p => p.provider === "printful"));
  assert.ok(products.every(p => Number.isInteger(p.printfulProductId) && p.printfulProductId > 0));
  assert.ok(products.every(p => p.status === "coming_soon"));
  assert.ok(products.every(p => existsSync("public/" + p.image.replace(/^\//, ""))));
  assert.equal(products.filter(p => p.fulfillmentMappingVerified).length, 13);
  assert.deepEqual(products.filter(p => !p.fulfillmentMappingVerified).map(p => p.id), ["tb3-official-duffel-black"]);
});

test("public catalog is linked to live Printful provider draft without enabling checkout", () => {
  const page = readFileSync("app/tarris/page.tsx", "utf8");
  assert.match(page, /import \{ tb3MerchCatalog \} from "@\/lib\/tb3\/merch-catalog"/);
  assert.match(page, /tb3MerchCatalog\.map/);
  assert.doesNotMatch(page, /official-public-catalog\.json/);
  assert.match(page, /Merchandise ordering coming soon/);
  assert.match(page, />COMING SOON<\/span>/);
  const prod = JSON.parse(readFileSync("public/tb3/merch/manifest.json","utf8"));
  assert.ok(prod.every((x: {status: string}) => x.status==="coming_soon"));
});
