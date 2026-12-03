import "server-only";
import { paypalConfig } from "./paypal-config";
import { paypalTransport, verifyPayPalWebhook } from "./paypal-transport";
import { paypalService } from "./paypal-service";
import { paypalLedger } from "./paypal-ledger";
import { isTb3ProductionLedgerTarget, paypalDatabaseUrl } from "./paypal-database-config";
import { isTb3SandboxTestCheckoutEnabled, resolveTb3SandboxTestCart } from "./paypal-sandbox-test-item";
import { tb3Printful } from "./printful-client";
import { isTb3ProductPurchaseReady, tb3MerchCatalog } from "./merch-catalog";
import { resolveTb3Cart } from "./merch-cart";
import { cents, type Lines, type PayPalIntent } from "./paypal-types";
import { runTb3SandboxPayeeDiagnostic } from "./paypal-sandbox-payee-diagnostic";
import { tb3DestinationTaxRule, tb3TaxCents, tb3TaxPolicy } from "./paypal-tax";
import { tb3OrderNotificationSender } from "./paypal-notifications";

const states = new Set(
  "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(
    " ",
  ),
);
export async function quotePayPalOrder(
  lines: Lines,
  recipient: PayPalIntent["recipient"],
) {
  if (paypalConfig()?.mode !== "live")
    throw Error("Live Printful quote unavailable in sandbox");
  if (!states.has(recipient.state_code))
    throw Error("Unsupported delivery state");
  const ratesForDestination = tb3DestinationTaxRule(tb3TaxPolicy(), recipient.state_code, recipient.zip);
  for (const productId of new Set(lines.map((x) => x.productId))) {
    const detail = await tb3Printful<{
      sync_variants?: {
        id: number;
        variant_id: number;
        is_ignored?: boolean;
        availability_status?: string;
        files?: unknown[];
      }[];
    }>("/store/products/" + productId);
    for (const line of lines.filter((x) => x.productId === productId)) {
      const v = detail.sync_variants?.find((v) => v.id === line.variantId);
      if (
        !v ||
        v.variant_id !== line.catalogVariantId ||
        v.is_ignored ||
        ["discontinued", "out_of_stock", "temporary_out_of_stock"].includes(
          v.availability_status || "",
        ) ||
        !v.files?.length
      )
        throw Error("Catalog variant unavailable");
    }
  }
  const rates = await tb3Printful<
    { id: string; rate: string; currency: string }[]
  >("/shipping/rates", {
    method: "POST",
    body: JSON.stringify({
      recipient,
      currency: "USD",
      items: lines.map((x) => ({
        variant_id: x.catalogVariantId,
        quantity: x.quantity,
        value: (x.unitAmount / 100).toFixed(2),
      })),
    }),
  });
  const valid = rates
    .filter((x) => x.currency === "USD" && /^[A-Za-z0-9_-]{1,40}$/.test(x.id))
    .flatMap((x) => {
      try {
        return [{ ...x, cost: cents(x.rate) }];
      } catch {
        return [];
      }
    })
    .sort((a, b) => a.cost - b.cost);
  if (!valid.length) throw Error("Shipping quote unavailable");
  const rate = valid[0]!;
  const subtotal = lines.reduce((total, line) => total + line.unitAmount * line.quantity, 0);
  return { shipping: rate.cost, tax: tb3TaxCents(ratesForDestination, subtotal, rate.cost), shippingMethod: rate.id };
}
export function getPayPalWebhookRuntime() {
  const checkout = getPayPalRuntime();
  if (checkout) return checkout;
  const config = paypalConfig("reconciliation");
  const databaseUrl = paypalDatabaseUrl();
  if (!config || !databaseUrl) return null;
  try {
    const url = new URL(databaseUrl);
    if (!isTb3ProductionLedgerTarget(url) || url.searchParams.get("sslmode") === "disable") return null;
  } catch {
    return null;
  }
  const request = paypalTransport(config);
  const unavailable = () => { throw Error("TB3 checkout is disabled"); };
  const reconciliation = paypalService(config, {
    ledger: paypalLedger,
    request: (path, method = "GET") => method === "GET" ? request(path) : unavailable(),
    resolveCart: unavailable,
    quote: unavailable,
    printful: unavailable,
    notifyOrder: tb3OrderNotificationSender(),
    autoConfirm: false,
    fundingVerified: false,
    costCap: 0,
  });
  return {
    service: { webhook: (event: Parameters<typeof reconciliation.webhook>[0]) => reconciliation.webhook(event, true) },
    verify: (headers: Headers, event: unknown) => verifyPayPalWebhook(headers, event, config, request),
  };
}

export function getPayPalRuntime() {
  const config = paypalConfig();
  const databaseUrl = paypalDatabaseUrl();
  const sandboxTestItem = config?.mode === "sandbox" && isTb3SandboxTestCheckoutEnabled({
    vercelEnv: process.env.VERCEL_ENV,
    branch: process.env.VERCEL_GIT_COMMIT_REF,
    paypalEnv: process.env.TB3_PAYPAL_ENV,
    checkoutEnabled: process.env.TB3_PAYPAL_ENABLED,
    testItemEnabled: process.env.TB3_PAYPAL_SANDBOX_TEST_ITEM_ENABLED,
    databaseUrl,
    printfulDraftApproved: process.env.TB3_MERCH_DRAFT_FULFILLMENT_APPROVED,
    printfulAutoApproved: process.env.TB3_PAYPAL_AUTO_FULFILLMENT_APPROVED,
  });
  if (!config || (!sandboxTestItem && !tb3MerchCatalog.some((product) => isTb3ProductPurchaseReady(product)))) return null;
  const resolveCart = sandboxTestItem ? resolveTb3SandboxTestCart : resolveTb3Cart;
  if (config.mode === "sandbox") {
    if (!databaseUrl) return null;
    const request = paypalTransport(config);
    const service = paypalService(config, {
      ledger: paypalLedger,
      request,
      resolveCart,
      quote: async () => {
        throw Error("Sandbox must not request a provider quote");
      },
      printful: async () => {
        throw Error("Sandbox must not access Printful");
      },
      autoConfirm: false,
      fundingVerified: false,
      costCap: 0,
    });
    return {
      config,
      service,
      sandboxTestItem,
      ...(sandboxTestItem ? { sandboxPayeeDiagnostic: () => runTb3SandboxPayeeDiagnostic(request, config.merchantId) } : {}),
      verify: (headers: Headers, event: unknown) =>
        verifyPayPalWebhook(headers, event, config, request),
    };
  }
  if (
    !config ||
    !(
      process.env.TB3_PAYPAL_DATABASE_URL ||
      process.env.EA_MERCHANT_DATABASE_URL
    ) ||
    !process.env.PRINTFUL_API_KEY?.trim() ||
    process.env.TB3_PRINTFUL_CATALOG_VERIFIED !== "true" ||
    process.env.TB3_PRINTFUL_FUNDING_VERIFIED !== "true" ||
    process.env.TB3_MERCH_DRAFT_FULFILLMENT_APPROVED !== "true" ||
    !tb3TaxPolicy()
  )
    return null;
  const request = paypalTransport(config);
  const service = paypalService(config, {
    ledger: paypalLedger,
    request,
    resolveCart,
    quote: quotePayPalOrder,
    printful: tb3Printful,
    notifyOrder: tb3OrderNotificationSender(),
    autoConfirm: process.env.TB3_PAYPAL_AUTO_FULFILLMENT_APPROVED === "true",
    fundingVerified: true,
    costCap: Number(process.env.TB3_MERCH_MAX_PRINTFUL_COST_CENTS),
    commerceEnabled: () => process.env.TB3_PAYPAL_ENABLED === "true" &&
      process.env.VERCEL_ENV === "production",
    approval: () => ({
      autoConfirm: process.env.TB3_PAYPAL_AUTO_FULFILLMENT_APPROVED === "true",
      fundingVerified: process.env.TB3_PRINTFUL_FUNDING_VERIFIED === "true",
      costCap: Number(process.env.TB3_MERCH_MAX_PRINTFUL_COST_CENTS),
    }),
  });
  return {
    config,
    service,
    sandboxTestItem,
    verify: (headers: Headers, event: unknown) =>
      verifyPayPalWebhook(headers, event, config, request),
  };
}
