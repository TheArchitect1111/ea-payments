import type { Tb3MerchProduct } from "./merch-catalog";

export type Tb3PrintfulSyncProduct = {
  sync_product?: { id?: number; name?: string; thumbnail_url?: string | null };
  sync_variants?: Array<{
    id?: number;
    variant_id?: number;
    product?: { product_id?: number; variant_id?: number };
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
const same = (left: string | undefined | null, right: string) =>
  typeof left === "string" && left.trim().toLowerCase() === right.trim().toLowerCase();
const retailMatches = (remote: string | undefined | null, price: number) =>
  typeof remote === "string" && /^\d+(?:\.\d{1,2})?$/.test(remote) &&
  Number.isFinite(price) && Math.round(Number(remote) * 100) === Math.round(price * 100);

/**
 * A verified mapping means live Printful sync identity, exact size/color, retail,
 * manufacturing artwork and inventory restrictions match the local catalog.
 * Printful v1 may return no SKU for a valid sync variant; orders use its sync ID.
 * This does not certify funding, shipping, taxes, merchant billing, or artwork design approval.
 */
export function auditTb3PrintfulCatalog(
  catalog: Tb3MerchProduct[],
  results: Map<number, Tb3PrintfulSyncProduct>,
) {
  const products = catalog.map((product) => {
    const remote = results.get(product.printfulProductId);
    const correctProduct = remote?.sync_product?.id === product.printfulProductId;
    const issues: string[] = [];
    let matchedVariants = 0;
    let verifiedVariants = 0;
    let skuPresent = 0;
    let restrictedVariants = 0;
    if (!correctProduct) issues.push("product_id_unverified");
    if (!same(remote?.sync_product?.name, product.name))
      issues.push("product_name_mismatch");
    if (!Array.isArray(remote?.sync_variants)) issues.push("variant_list_unavailable");
    if (Array.isArray(remote?.sync_variants) && remote.sync_variants.length !== product.variants.length)
      issues.push("provider_variant_count_mismatch");

    const localIds = new Set<number>();
    for (const variant of product.variants) {
      if (localIds.has(variant.id)) {
        issues.push("duplicate_local_variant:" + variant.id);
        continue;
      }
      localIds.add(variant.id);
      const matches = remote?.sync_variants?.filter((v) => v.id === variant.id) ?? [];
      const actual = matches[0];
      if (matches.length !== 1 || !actual || actual.variant_id !== variant.catalogVariantId) {
        issues.push("variant_missing_or_mismatched:" + variant.id);
        continue;
      }
      matchedVariants++;
      if (typeof actual.sku === "string" && actual.sku.trim()) skuPresent++;
      const segments = typeof actual.name === "string" ? actual.name.split("/").map((s) => s.trim()) : [];
      // This specific AOP duffel prints black panel art onto the supplier's WHITE base.
      // Require all known panel placements; never generally treat White as Black.
      const duffelWhitePrintBlank = product.id === "tb3-official-duffel-black" &&
        product.printfulProductId === 485116492 && variant.id === 5593683591 &&
        variant.catalogVariantId === 12021 && same(product.color, "Black") &&
        same(remote?.sync_product?.name, "TB3 Official Duffel Bag - Black") &&
        same(segments.at(-2), "White") &&
        ["default", "back", "sides", "top", "bottom", "pocket"].every((type) =>
          actual.files?.some((file) => file?.type === type));
      if (!same(segments.at(-2), product.color) && !duffelWhitePrintBlank)
        issues.push("provider_color_mismatch:" + variant.id);
      if (!same(segments.at(-1), variant.size))
        issues.push("provider_size_mismatch:" + variant.id);
      if (!retailMatches(actual.retail_price, variant.price))
        issues.push("provider_retail_mismatch:" + variant.id);
      if (!same(actual.currency, product.currency))
        issues.push("provider_currency_mismatch:" + variant.id);
      if (actual.is_ignored === true)
        issues.push("ignored_variant:" + variant.id);
      if (!Array.isArray(actual.files) || !actual.files.some((file) => file && typeof file.type === "string" && file.type !== "preview"))
        issues.push("manufacturing_artwork_missing:" + variant.id);
      const localRestricted = unavailable.has(variant.availabilityStatus ?? "");
      const providerRestricted = unavailable.has(actual.availability_status ?? "");
      if (providerRestricted && !localRestricted)
        issues.push("provider_stock_not_reflected_locally:" + variant.id);
      if (localRestricted || providerRestricted) restrictedVariants++;

      // Count only identities and variants that pass every independent mapping condition.
      const idSpecificIssues = issues.some((issue) => issue.endsWith(":" + variant.id));
      if (!idSpecificIssues && correctProduct) verifiedVariants++;
    }

    const mappingVerified = correctProduct && issues.length === 0 &&
      matchedVariants === product.variants.length && verifiedVariants === product.variants.length;
    return {
      product: product.id,
      printfulProductId: product.printfulProductId,
      expectedVariants: product.variants.length,
      matchedVariants,
      verifiedVariants,
      restrictedVariants,
      skuPresent,
      mappingVerified,
      issues,
    };
  });
  return {
    productCount: products.length,
    expectedVariantCount: products.reduce((sum, p) => sum + p.expectedVariants, 0),
    matchedVariantCount: products.reduce((sum, p) => sum + p.matchedVariants, 0),
    verifiedVariantCount: products.reduce((sum, p) => sum + p.verifiedVariants, 0),
    restrictedVariantCount: products.reduce((sum, p) => sum + p.restrictedVariants, 0),
    skuPresentCount: products.reduce((sum, p) => sum + p.skuPresent, 0),
    verifiedProductCount: products.filter((p) => p.mappingVerified).length,
    // Read-only: never updates the canonical catalog or enables checkout.
    readyToReview: products.length > 0 && products.every((p) => p.mappingVerified),
    products,
  };
}
