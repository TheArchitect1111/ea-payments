/** TB3 read-only provider BASE-cost estimates in Preview.
 * Live production cost quotes may differ due to Printful discounts/print placements.
 * This never writes orders, generates shipping labels or changes pricing.
 */
import { readFileSync } from "node:fs";
type SyncVariant = { id?: number; variant_id?: number; product?: { product_id?: number; variant_id?: number } };
type SyncResult = { sync_variants?: SyncVariant[] };
type CatalogVariant = { id?: number; price?: string };
const branch = "release/tb3-independent-blockers-20261130";
const output = (status: string, details: Record<string, unknown> = {}) =>
  console.log("TB3_PRINTFUL_BASE_COST_AUDIT " + JSON.stringify({ status, ...details }));
if (process.env.VERCEL_ENV !== "preview" || process.env.VERCEL_GIT_COMMIT_REF !== branch) {
  output("SKIPPED_OUT_OF_SCOPE");
} else {
  const key = process.env.PRINTFUL_API_KEY?.trim();
  if (!key) {
    output("PREVIEW_KEY_NOT_CONFIGURED");
  } else {
    try {
      const products = JSON.parse(readFileSync(new URL("../public/tb3/merch/manifest.json", import.meta.url), "utf8")) as Array<{
        id: string; printfulProductId: number; variants: Array<{ id: number; price: number }>;
      }>;
      const get = async (path: string) => {
        const response = await fetch("https://api.printful.com" + path, {
          method: "GET", headers: { Authorization: "Bearer " + key, "X-PF-Store-Id": "18945233", Accept: "application/json" },
          redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15000),
        });
        if (!response.ok) throw new Error("PROVIDER_STATUS_" + response.status);
        const body = await response.json() as { code?: number; result?: unknown };
        if (body.code !== 200 || !body.result) throw new Error("PROVIDER_RESPONSE_MISSING");
        return body.result;
      };
      const sync = new Map<number, SyncVariant>();
      for (const p of products) {
        const result = await get("/store/products/" + p.printfulProductId) as SyncResult;
        for (const v of result.sync_variants ?? []) {
          if (typeof v.id === "number") sync.set(v.id, v);
        }
      }
      const productIds = [...new Set([...sync.values()].map(v => v.product?.product_id).filter((n): n is number =>
        typeof n === "number" && Number.isSafeInteger(n) && n > 0))];
      const cost = new Map<number, number>();
      for (const id of productIds) {
        const result = await get("/products/" + id) as { variants?: CatalogVariant[] };
        for (const v of result.variants ?? []) {
          const n = Number(v.price);
          if (typeof v.id === "number" && typeof v.price === "string" && Number.isFinite(n) && n >= 0)
            cost.set(v.id, n);
        }
      }
      const report = products.map(p => {
        const prices = p.variants.map(v => {
          const mapped = sync.get(v.id);
          const base = mapped?.product?.variant_id ? cost.get(mapped.product.variant_id) : undefined;
          return base === undefined ? null : { retail: v.price, base };
        });
        const known = prices.filter((x): x is { retail: number; base: number } => x !== null);
        return {
          product: p.id, expectedVariants: p.variants.length,
          knownBaseCosts: known.length,
          minimumGrossSpreadUsd: known.length ? Math.min(...known.map(x => Math.round((x.retail - x.base) * 100) / 100)) : null,
          maximumBaseCostUsd: known.length ? Math.max(...known.map(x => x.base)) : null,
          // Print placement fees, taxes, payment fees, shipping, discounts NOT included.
        };
      });
      for (const item of report) output("PRODUCT_BASE_COST_ESTIMATE", item);
      output("BASE_COST_ESTIMATE", {
        estimateOnly: true, excludes: ["additional_print_placements", "shipping", "tax", "payment_fees", "discounts"],
        productCount: products.length, catalogProductCount: productIds.length,
        mappedCostVariants: report.reduce((n, p) => n + p.knownBaseCosts, 0),
        negativeBaseCostSpreadProducts: report.filter((p) => p.minimumGrossSpreadUsd !== null && p.minimumGrossSpreadUsd < 0).map((p) => p.product),
      });
    } catch {
      output("BASE_COST_UNAVAILABLE");
    }
  }
}
