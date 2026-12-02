import { tb3OrderNotificationSender } from "../lib/tb3/paypal-notifications";
import type { PayPalIntent } from "../lib/tb3/paypal-types";

// Resend's simulator records delivery events without sending mail to a real recipient.
const sink = "delivered@resend.dev";
const report = (status: string, extra: object = {}) => console.log("TB3_RESEND_PROBE " + JSON.stringify({ status, ...extra }));
if (process.env.VERCEL_ENV === "production" && process.env.TB3_STAGED_PREFLIGHT === "true" &&
    process.env.TB3_PAYPAL_ENABLED === "false" && process.env.TB3_STAGED_SKIP_NOTIFICATION_PROBE !== "true") {
  let id = "";
  const send = tb3OrderNotificationSender({
    ...process.env,
    TB3_ORDER_NOTIFICATIONS_ENABLED: "true",
    TB3_ORDER_NOTIFICATION_EMAIL: sink,
  }, async (input, init) => {
    const response = await fetch(input, init);
    if (response.ok) {
      const accepted = await response.clone().json() as { id?: string };
      id = accepted.id ?? "";
    }
    return response;
  });
  if (!send) report("CONFIGURATION_UNAVAILABLE");
  else {
    const order: PayPalIntent = {
      id: "f".repeat(64), tenant: "tarris", mode: "live", merchantId: "SIMULATED",
      inputHash: "fixture", createdAt: "2026-12-02T00:00:00Z", email: sink,
      recipient: { name: "Quote Test", address1: "2201 University Blvd", city: "Tuscaloosa", state_code: "AL", country_code: "US", zip: "35401" },
      lines: [], subtotal: 3500, shipping: 500, tax: 0, shippingMethod: "FIXTURE", total: 4000,
      paypalId: "SIMULATEDORDER", captureId: "SIMULATEDCAPTURE", state: "paid", fulfillment: "pending",
    };
    try {
      await send("customer", order);
      if (!/^[a-f0-9-]{36}$/i.test(id)) throw Error("Unexpected message reference");
      for (let attempt = 0; attempt < 6; attempt++) {
        const response = await fetch("https://api.resend.com/emails/" + id, {
          headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
          redirect: "error", signal: AbortSignal.timeout(5000),
        });
        if (!response.ok) {
          await response.body?.cancel();
          if (response.status === 404 && attempt < 5) {
            await new Promise((resolve) => setTimeout(resolve, 2000));
            continue;
          }
          report("ACCEPTED_EVENT_UNAVAILABLE", { httpStatus: response.status });
          break;
        }
        const event = await response.json() as { last_event?: string };
        if (event.last_event === "delivered") {
          report("SIMULATED_DELIVERY_CONFIRMED");
          break;
        }
        if (attempt === 5) report("ACCEPTED_EVENT_PENDING");
        else await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    } catch {
      report("SEND_UNVERIFIED");
    }
  }
}
