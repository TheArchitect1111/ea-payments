import type { Tb3MerchProduct } from "./merch-catalog";

export type Tb3PrintfulSyncProduct = {
  sync_product?: { id?: number; name?: string };
  sync_variants?: Array<{
    id?: number;
    variant_id?: number;
    sku?: string | null;
    name?: string | null;
    retail_price?: string | null;
    currency?: string | null;
    is_ignored?: boolean;
    availability_status?: string | null;
    files?: Array<{ type?: string | null }> | null;
  }>;
};

const unavailable = new Set(["out_of_stock", "temporary_out_of_stock", "discontinued", "ignored"]);

export function auditTb3PrintfulCatalog(
  catalog: Tb3MerchProduct[],
  results: Map<number, Tb3PrintfulSyncProduct>,
) {
  const products = catalog.map((product) => {
    const remote = results.get(product.printfulProductId);
    const correctProduct = remote?.sync_product?.id === product.printfulProductId;
    const duplicateIds = new Set<number>();
    const issues: string[] = [];
    let matchedVariants = 0;
    let verifiedVariants = 0;
    let skuPresent = 0;
    for (const variant of product.variants) {
      const matches = remote?.sync_variants?.filter((v) => v.id === variant.id) ?? [];
      const actual = matches[0];
      if (matches.length !== 1 || !actual || actual.variant_id !== variant.catalogVariantId) {
        issues.push("variant_missing_or_mismatched:" + variant.id);
        continue;
      }
      if (duplicateIds.has(variant.id)) {
        issues.push("duplicate_local_variant:" + variant.id);
        continue;
      }
      duplicateIds.add(variant.id);
      matchedVariants++;
      const sku = typeof actual.sku === "string" ? actual.sku.trim() : "";
      if (sku) skuPresent++;
      if (unavailable.has(variant.availabilityStatus ?? "")) {
        issues.push("locally_restricted_variant:" + variant.id);
        continue;
      }
      if (!sku) {
        issues.push("sku_unverified:" + variant.id);
        continue;
      }
      if (actual.is_ignored === true) {
        issues.push("ignored_variant:" + variant.id);
        continue;
      }
      if (unavailable.has(actual.availability_status ?? "")) {
        issues.push("unavailable_variant:" + variant.id);
        continue;
      }
      if (!Array.isArray(actual.files) || actual.files.length === 0) {
        issues.push("missing_artwork:" + variant.id);
        continue;
      }
      verifiedVariants++;
    }
    if (!correctProduct) issues.unshift("product_id_unverified");
    if (!Array.isArray(remote?.sync_variants)) issues.push("variant_list_unavailable");
    return {
      product: product.id,
      printfulProductId: product.printfulProductId,
      expectedVariants: product.variants.length,
      matchedVariants,
      verifiedVariants: correctProduct ? verifiedVariants : 0,
      skuPresent: correctProduct ? skuPresent : 0,
      mappingVerified: correctProduct && issues.length === 0 &&
        matchedVariants === product.variants.length &&
        verifiedVariants === product.variants.length,
      issues,
    };
  });
  return {
    productCount: products.length,
    expectedVariantCount: products.reduce((sum, p) => sum + p.expectedVariants, 0),
    matchedVariantCount: products.reduce((sum, p) => sum + p.matchedVariants, 0),
    verifiedVariantCount: products.reduce((sum, p) => sum + p.verifiedVariants, 0),
    skuPresentCount: products.reduce((sum, p) => sum + p.skuPresent, 0),
    verifiedProductCount: products.filter((p) => p.mappingVerified).length,
    // Review-only: never modify the canonical catalog or activate checkout here.
    readyToReview: products.every((p) => p.mappingVerified),
    products,
  };
}
