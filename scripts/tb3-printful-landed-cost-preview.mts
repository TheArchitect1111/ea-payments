import { readFileSync } from "node:fs";
import { requestTb3Printful, PrintfulError } from "../lib/tb3/printful-transport";
import { cents } from "../lib/tb3/paypal-types";
import { printfulUsdCents } from "../lib/tb3/fulfillment-approval";
import { isTb3ProductPurchaseReady, type Tb3MerchProduct } from "../lib/tb3/merch-catalog";

const branch = "release/tb3-final-20261202";
// Public civic buildings, used only as quote destinations.
const destinations = [
  { country_code: "US", state_code: "AL", city: "Tuscaloosa", zip: "35401", address1: "2201 University Blvd" },
  { country_code: "US", state_code: "CA", city: "Los Angeles", zip: "90012", address1: "200 N Spring St" },
];
const report = (result: object) => console.log("TB3_PRINTFUL_LANDED " + JSON.stringify(result));

const preview = process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === branch &&
  process.env.TB3_PREVIEW_QUOTE_PREFLIGHT === "true";
const staging = process.env.VERCEL_ENV === "production" && process.env.TB3_STAGED_PREFLIGHT === "true" &&
  process.env.TB3_PAYPAL_ENABLED === "false";
if (preview || staging) {
  const apiKey = process.env.PRINTFUL_API_KEY?.trim();
  if (!apiKey) {
    report({ status: "KEY_UNAVAILABLE" });
  } else {
    const catalog = JSON.parse(readFileSync(new URL("../public/tb3/merch/manifest.json", import.meta.url), "utf8")) as Tb3MerchProduct[];
    const selection = process.env.TB3_STAGED_QUOTE_PRODUCT_IDS?.split(",").filter(Boolean) ?? [];
    if (selection.some((id) => !catalog.some((product) => product.id === id))) throw Error("Invalid TB3 quote selection");
    const options = { apiKey, storeId: 18945233, fetcher: fetch };
    type Rate = { id: string; rate: string; currency: string };
    type Estimate = { costs: { currency: string; total: string | number; shipping: string | number } };
    let verified = 0;
    let failed = 0;

    for (const product of catalog.filter((item) => !selection.length || selection.includes(item.id))) {
      const eligible = product.variants.filter((entry) => isTb3ProductPurchaseReady({ ...product, status: "available" }, entry));
      const variant = eligible.find((entry) => entry.size === "M") ?? eligible[0];
      if (!product.fulfillmentMappingVerified || !variant) throw Error("TB3 quote catalog is incomplete");
      for (const recipient of destinations) {
        let stage = "shipping";
        const context = { product: product.id, size: variant.size, state: recipient.state_code, zip: recipient.zip };
        try {
          const retail = variant.price.toFixed(2);
          const rates = await requestTb3Printful<Rate[]>("/shipping/rates", {
            method: "POST",
            body: JSON.stringify({ recipient, currency: "USD", items: [{ variant_id: variant.catalogVariantId, quantity: 1, value: retail }] }),
          }, options);
          const rate = rates.filter((entry) => entry.currency === "USD" && /^[A-Za-z0-9_-]{1,40}$/.test(entry.id))
            .sort((a, b) => cents(a.rate) - cents(b.rate))[0];
          if (!rate) throw Error("No USD shipping rate");
          report({ ...context, status: "SHIPPING_QUOTED", shippingMethod: rate.id, shippingCents: cents(rate.rate) });
          stage = "landed_cost";
          const estimate = await requestTb3Printful<Estimate>("/orders/estimate-costs", {
            method: "POST",
            body: JSON.stringify({
              recipient: { ...recipient, name: "TB3 Quote Test" },
              shipping: rate.id,
              items: [{ sync_variant_id: variant.id, quantity: 1, retail_price: retail }],
            }),
          }, options);
          if (estimate.costs.currency !== "USD") throw Error("Unexpected estimate currency");
          const landed = printfulUsdCents(estimate.costs.total);
          const supplierShipping = printfulUsdCents(estimate.costs.shipping);
          if (landed === null || supplierShipping === null) {
            stage = "invalid_supplier_amount";
            throw Error("Unexpected estimate amount");
          }
          const shipping = cents(rate.rate);
          report({
            ...context, status: "VERIFIED_ESTIMATE", shippingMethod: rate.id, shippingCents: shipping,
            supplierShippingCents: supplierShipping, supplierLandedCents: landed,
            contributionBeforePaymentFeesCents: cents(retail) + shipping - landed,
          });
          verified++;
        } catch (error) {
          report({ ...context, status: "QUOTE_UNAVAILABLE", stage, httpStatus: error instanceof PrintfulError ? error.status : null });
          failed++;
        }
      }
    }
    report({ status: "COMPLETE", verified, failed, excludes: ["payment_fees", "refunds", "overheads"] });
  }
}
