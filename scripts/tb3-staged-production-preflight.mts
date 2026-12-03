import { tb3PayPalOAuthConfig } from "../lib/tb3/paypal-oauth-config";
import { requestTb3PayPalOAuthToken } from "../lib/tb3/paypal-oauth-token";
import { paypalDatabaseUrl } from "../lib/tb3/paypal-database-config";

const report = (values: object) => console.log("TB3_STAGED_PREFLIGHT " + JSON.stringify(values));
const expectedWebhook = "https://tb3.online/api/tb3/paypal/webhook";

if (process.env.VERCEL_ENV === "production" && process.env.TB3_STAGED_PREFLIGHT === "true" &&
    process.env.TB3_STAGED_SKIP_PAYMENT_PROBE !== "true") {
  if (process.env.TB3_PAYPAL_ENABLED !== "false") throw Error("Staged TB3 checkout must be explicitly disabled");
  if (paypalDatabaseUrl()) await import(new URL("./tb3-verify-live-ledger.mts", import.meta.url).href);
  else report({ ledger: "UNCONFIGURED" });

  const config = tb3PayPalOAuthConfig();
  if (config) {
    try {
      const oauth = await requestTb3PayPalOAuthToken(config);
      report({ liveOAuthHttpStatus: oauth.status });
      if (oauth.ok) {
        const { access_token: token } = await oauth.json() as { access_token?: unknown };
        if (typeof token !== "string" || !token) throw Error("Live access token missing");
        const response = await fetch("https://api-m.paypal.com/v1/notifications/webhooks", {
          headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
          redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000),
        });
        if (response.ok) {
          type Webhook = { id?: string; url?: string; event_types?: { name?: string }[] };
          const body = await response.json() as { webhooks?: Webhook[] };
          const matches = (body.webhooks ?? []).filter((hook) => hook.url === expectedWebhook);
          const events = new Set(matches[0]?.event_types?.map((event) => event.name));
          report({
            webhookCount: matches.length, captureSubscribed: events.has("PAYMENT.CAPTURE.COMPLETED") || events.has("*"),
            refundSubscribed: events.has("PAYMENT.CAPTURE.REFUNDED") || events.has("*"),
            configuredIdMatches: matches.length === 1 && Boolean(matches[0]?.id) && matches[0]?.id === process.env.TB3_PAYPAL_WEBHOOK_ID,
            merchantIdPresent: Boolean(process.env.TB3_PAYPAL_MERCHANT_ID?.trim()),
          });
        } else {
          await response.body?.cancel();
          report({ webhookListHttpStatus: response.status });
        }
      } else await oauth.body?.cancel();
    } catch {
      report({ productionPayPal: "PROBE_UNAVAILABLE" });
    }
  } else report({ liveOAuth: "UNCONFIGURED" });
}
