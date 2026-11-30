/**
 * TB3-only, Preview-only, read-only provider audit.
 * Intentionally reports no credentials, request headers, provider response body,
 * customer data, and never writes a manifest or sends a manufacturing request.
 * npm postbuild runs after Next build on the scoped PR Preview; all other builds skip.
 */
import { readFileSync } from "node:fs";
import { auditTb3PrintfulCatalog, type Tb3PrintfulSyncProduct } from "../lib/tb3/printful-catalog-audit";
import type { Tb3MerchProduct } from "../lib/tb3/merch-catalog";

const BRANCH = "release/tb3-independent-blockers-20261130";
const print = (status: string, details: Record<string, unknown> = {}) =>
  console.log("TB3_PRINTFUL_PROVIDER_AUDIT " + JSON.stringify({ status, ...details }));

if (process.env.VERCEL_ENV !== "preview" || process.env.VERCEL_GIT_COMMIT_REF !== BRANCH) {
  print("SKIPPED_OUT_OF_SCOPE");
} else {
  const credential = process.env.PRINTFUL_API_KEY?.trim();
  if (!credential) {
    print("PREVIEW_KEY_NOT_CONFIGURED");
  } else {
    try {
      const catalog = JSON.parse(readFileSync(new URL("../public/tb3/merch/manifest.json", import.meta.url), "utf8")) as Tb3MerchProduct[];
      if (!Array.isArray(catalog) || catalog.length !== 14 || catalog.reduce((n, p) => n + p.variants.length, 0) !== 82 ||
        catalog.some((p) => p.provider !== "printful" || !Number.isSafeInteger(p.printfulProductId) || p.printfulProductId <= 0)) {
        print("LOCAL_CATALOG_INCOMPLETE");
      } else {
        // Confirm whether the public TB3 red/white catalog also exists anywhere in this store.
        // Product names and IDs only; no account, billing, order, or customer information.
        try {
          const inventoryResponse = await fetch("https://api.printful.com/store/products?limit=100&offset=0", {
            method: "GET",
            headers: { Authorization: "Bearer " + credential, "X-PF-Store-Id": "18945233", Accept: "application/json" },
            redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15000),
          });
          if (!inventoryResponse.ok) throw new Error("inventory HTTP status " + inventoryResponse.status);
          const inventory = await inventoryResponse.json() as {
            code?: number; result?: Array<{ id?: number; name?: string; variants?: number }>;
            paging?: { total?: number; limit?: number; offset?: number };
          };
          if (inventory.code !== 200 || !Array.isArray(inventory.result)) throw new Error("inventory response invalid");
          print("STORE_PRODUCT_INVENTORY", {
            storeId: 18945233, totalReported: inventory.paging?.total ?? null,
            returnedCount: inventory.result.length,
            products: inventory.result.map((p) => ({ id: p.id, name: p.name, variants: p.variants })),
          });
        } catch {
          print("STORE_PRODUCT_INVENTORY_UNAVAILABLE");
        }
        const remote = new Map<number, Tb3PrintfulSyncProduct>();
        const failures: Array<{ product: string; httpStatus: number }> = [];
        // Concurrency cap: 3 GET-only metadata calls at a time.
        for (let offset = 0; offset < catalog.length; offset += 3) {
          await Promise.all(catalog.slice(offset, offset + 3).map(async (product) => {
            let status = 0;
            try {
              const response = await fetch("https://api.printful.com/store/products/" + product.printfulProductId, {
                method: "GET",
                headers: {
                  Authorization: "Bearer " + credential,
                  "X-PF-Store-Id": "18945233",
                  Accept: "application/json",
                },
                redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15000),
              });
              status = response.status;
              if (!response.ok) throw new Error("Provider status");
              const body: unknown = await response.json();
              if (!body || typeof body !== "object" || (body as { code?: number }).code !== 200 ||
                !(body as { result?: unknown }).result || typeof (body as { result?: unknown }).result !== "object") {
                throw new Error("Provider response invalid");
              }
              remote.set(product.printfulProductId, (body as { result: Tb3PrintfulSyncProduct }).result);
            } catch {
              failures.push({ product: product.id, httpStatus: status });
            }
          }));
        }
        if (failures.length) {
          print("PROVIDER_READ_INCOMPLETE", {
            successfulProductReads: remote.size,
            failureCount: failures.length,
            failures: failures.sort((a,b) => a.product.localeCompare(b.product)),
          });
        } else {
          // Compact per-product provider metadata for human comparison; no file URLs or raw provider payloads.
          for (const product of catalog) {
            const source = remote.get(product.printfulProductId);
            print("PRODUCT_METADATA", {
              product: product.id,
              remoteName: source?.sync_product?.name ?? null,
              variants: source?.sync_variants?.map((v) => ({
                id: v.id, name: v.name ?? null, retailPrice: v.retail_price ?? null,
                currency: v.currency ?? null, availability: v.availability_status ?? null,
                ignored: v.is_ignored === true,
                fileTypes: Array.isArray(v.files) ? v.files.map((file) => file.type ?? "unspecified") : [],
              })) ?? [],
            });
          }
          // Only the publicly served Printful CDN product thumbnail, never print-file URLs.
          const duffelThumbnail = remote.get(485116492)?.sync_product?.thumbnail_url;
          if (typeof duffelThumbnail === "string") {
            try {
              const u = new URL(duffelThumbnail);
              if (u.protocol === "https:" && ["files.cdn.printful.com", "files.printful.com"].includes(u.hostname) && u.pathname !== "/" && /\.(png|jpe?g|webp)$/i.test(u.pathname) && !u.search)
                print("DUFFEL_PUBLIC_THUMBNAIL", { url: duffelThumbnail });
            } catch { /* Ignore unexpected provider thumbnail URL */ }
          }
          const result = auditTb3PrintfulCatalog(catalog, remote);
          print("READ_ONLY_AUDIT_COMPLETE", {
            storeId: 18945233,
            productCount: result.productCount,
            expectedVariantCount: result.expectedVariantCount,
            matchedVariantCount: result.matchedVariantCount,
            verifiedVariantCount: result.verifiedVariantCount,
            verifiedProductCount: result.verifiedProductCount,
            skuPresentCount: result.skuPresentCount,
            mappingsVerified: result.readyToReview,
            issues: result.products.filter((p) => p.issues.length).map((p) => ({ product: p.product, issues: p.issues })),
          });
        }
      }
    } catch {
      print("LOCAL_AUDIT_FAILED");
    }
  }
}
