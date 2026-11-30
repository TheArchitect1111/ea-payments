#!/usr/bin/env node
/**
 * TB3 independent fulfillment evidence processor.
 * Never places orders, creates drafts, or alters the public manifest.
 * Optionally verifies the 14 store products through a read-only Printful token.
 */
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const artifactDir = path.join(root, "artifacts", "tb3");
fs.mkdirSync(artifactDir, { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(root, "public/tb3/merch/manifest.json"), "utf8"));
const evidencePath = path.join(artifactDir, "printful-catalog-evidence.json");
const evidence = fs.existsSync(evidencePath)
  ? JSON.parse(fs.readFileSync(evidencePath, "utf8"))
  : null;
const providerToken = process.env.TB3_PRINTFUL_READONLY_TOKEN?.trim();
const storeId = 18945233;
const blocked = new Set(["out_of_stock", "temporary_out_of_stock", "discontinued"]);
const results = [];
const errors = [];
let providerChecked = 0;
let exactVariantMatches = 0;
let variantsWithFiles = 0;
let explicitlyAvailable = 0;
let restrictedVariants = 0;

function printValue(value) {
  if (value === undefined) return "NOT_RECORDED";
  return typeof value === "string" ? value : JSON.stringify(value);
}
async function fetchStoreProduct(productId) {
  const response = await fetch("https://api.printful.com/store/products/" + productId, {
    method: "GET",
    headers: {
      "Authorization": "Bearer " + providerToken,
      "X-PF-Store-Id": String(storeId),
    },
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw Error("Printful read failed (HTTP " + response.status + ")");
  const body = await response.json();
  if (body?.code !== 200 || !body.result?.sync_product || !Array.isArray(body.result.sync_variants)) {
    throw Error("Unexpected Printful store product response");
  }
  return body.result;
}

console.log("===== EXISTING PRINTFUL EVIDENCE =====");
if (evidence) {
  for (const key of ["verifiedAt", "storeId", "productsMatched", "variantsMatched", "printFileReferencesPresent", "structuralVerification", "fulfillmentAvailability", "productionCheckoutApproved"]) {
    console.log(key + ": " + printValue(evidence[key]));
  }
} else {
  console.log("Existing summary unavailable.");
}
console.log("===== PRODUCT AND VARIANT REVIEW =====");
for (const product of manifest) {
  let provider;
  let error;
  if (providerToken) {
    try {
      provider = await fetchStoreProduct(product.printfulProductId);
      providerChecked++;
    } catch (e) {
      error = String(e?.message ?? e);
      errors.push({ product: product.name, reason: error });
    }
  }
  const remoteVariants = new Map((provider?.sync_variants ?? []).map(v => [v.id, v]));
  const output = {
    name: product.name,
    productId: product.printfulProductId,
    image: product.image,
    manifestStatus: product.status,
    fulfillmentMappingVerified: product.fulfillmentMappingVerified,
    providerRetrieved: Boolean(provider),
    providerError: error ?? null,
    providerProductIdMatches: provider ? provider.sync_product?.id === product.printfulProductId : null,
    providerProductIgnored: provider ? Boolean(provider.sync_product?.is_ignored) : null,
    remoteThumbnailPresent: provider ? Boolean(provider.sync_product?.thumbnail_url) : null,
    variants: product.variants.map(v => {
      const remote = remoteVariants.get(v.id);
      const exact = Boolean(remote && remote.id === v.id && remote.variant_id === v.catalogVariantId && remote.sync_product_id === product.printfulProductId);
      const hasFiles = Boolean(remote && Array.isArray(remote.files) && remote.files.length > 0);
      const availability = remote?.availability_status ?? "NOT_REPORTED";
      const isRestricted = remote ? Boolean(remote.is_ignored) || blocked.has(availability) : null;
      if (exact) exactVariantMatches++;
      if (hasFiles) variantsWithFiles++;
      if (isRestricted) restrictedVariants++;
      if (exact && hasFiles && !isRestricted && availability !== "NOT_REPORTED") explicitlyAvailable++;
      return {
        size: v.size,
        syncVariantId: v.id,
        catalogVariantId: v.catalogVariantId,
        exactIdsMatch: provider ? exact : null,
        printFileReferencesPresent: provider ? hasFiles : null,
        availabilityStatus: availability,
        isIgnored: remote ? Boolean(remote.is_ignored) : null,
        restricted: isRestricted,
      };
    }),
  };
  output.structuralProviderMatch = provider ? Boolean(
    output.providerProductIdMatches && !output.providerProductIgnored &&
    output.variants.every(v => v.exactIdsMatch && v.printFileReferencesPresent)
  ) : null;
  // Structural validation alone cannot confirm artwork correctness, destination shipping,
  // fulfillment costs, active availability, merchant funding or authorization.
  output.productionFulfillmentApproved = false;
  results.push(output);
  console.log([
    product.name,
    provider ? "LIVE_READ_OK" : providerToken ? "PROVIDER_READ_ERROR" : "EXISTING_EVIDENCE_ONLY",
    provider ? output.variants.filter(v => v.exactIdsMatch && v.printFileReferencesPresent).length + "/" + output.variants.length + " mapped" : "",
    provider ? output.variants.filter(v => v.restricted).length + " restricted" : "",
  ].filter(Boolean).join(" | "));
}
const report = {
  generatedAt: new Date().toISOString(),
  type: "read-only TB3 Printful evidence review",
  storeId,
  currentApiRequested: Boolean(providerToken),
  currentApiProductsRetrieved: providerChecked,
  productCount: manifest.length,
  variantCount: manifest.reduce((n, x) => n + x.variants.length, 0),
  exactVariantMatches,
  variantsWithFiles,
  explicitlyAvailable,
  restrictedVariants,
  structuralEvidenceOnly: true,
  checkoutApproved: false,
  currentProviderErrors: errors,
  products: results,
  independentReadiness: {
    catalogStructure: manifest.length === 14 && manifest.reduce((n, x) => n + x.variants.length, 0) === 82 ? "PASS" : "FAIL",
    priorSummaryAvailable: Boolean(evidence),
    currentCatalogApi: !providerToken ? "NOT_TESTED" : providerChecked === 14 ? "PASS" : "PARTIAL",
    fulfillmentArtApproval: "PENDING_VISUAL_APPROVAL",
    destinationShippingAndCosts: "PENDING_LIVE_QUOTES",
    inventoryRestrictions: providerToken ? restrictedVariants : "UNKNOWN",
    fulfillmentFunding: "PENDING_APPROVAL",
    merchantLiveOAuth: "BLOCKED_401_PREVIOUSLY_VERIFIED",
    taxPolicy: "PENDING_APPROVAL",
    durableLiveLedger: "PENDING_HOSTED_VALIDATION",
    liveLaunchCertified: false,
  },
};
const destination = path.join(artifactDir, "tb3-fulfillment-readiness.json");
fs.writeFileSync(destination, JSON.stringify(report, null, 2) + "\n");
console.log("\n===== SUMMARY =====");
console.log(JSON.stringify({
  products: report.productCount,
  variants: report.variantCount,
  liveProductsChecked: providerChecked,
  exactVariantMatches,
  variantsWithFiles,
  explicitlyAvailable,
  restrictedVariants,
  providerErrors: errors.length,
  checkoutApproved: false,
  report: path.relative(root, destination),
}, null, 2));
console.log("No products enabled; no files changed outside of the report; no orders or charges created.");
