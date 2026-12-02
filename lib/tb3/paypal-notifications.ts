import { z } from "zod";
import { dollars, type PayPalIntent, type PayPalLedger } from "./paypal-types";

const recipients = ["customer", "operator"] as const;
type Recipient = typeof recipients[number];
type Send = (recipient: Recipient, row: PayPalIntent) => Promise<void>;
const retryWindowMs = 23 * 60 * 60 * 1000;

export function tb3OrderNotificationSender(env: Record<string, string | undefined> = process.env, fetcher = fetch): Send | undefined {
  const key = env.RESEND_API_KEY?.trim();
  const from = env.RESEND_FROM_EMAIL?.trim();
  const operator = z.email().safeParse(env.TB3_ORDER_NOTIFICATION_EMAIL?.trim());
  if (env.TB3_ORDER_NOTIFICATIONS_ENABLED !== "true" || !key || !from || !operator.success) return;
  return async (recipient, row) => {
    const payment = row.paypalId;
    if (row.mode !== "live" || row.state !== "paid" || !row.captureId || !payment) throw Error("Unverified payment");
    const customer = recipient === "customer";
    const response = await fetcher("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `tb3-paid/${row.id}/${recipient}`,
      },
      body: JSON.stringify({
        from, to: [customer ? row.email : operator.data],
        subject: customer ? "TB3 payment confirmation" : "TB3 merchandise payment received",
        text: customer
          ? `We received your TB3 merchandise payment.\nOrder reference: ${payment}\nMerchandise: $${dollars(row.subtotal)}\nShipping: $${dollars(row.shipping)}\nTax: $${dollars(row.tax)}\nTotal paid: $${dollars(row.total)} USD\nThis confirms payment. Shipment is tracked separately.`
          : "A TB3 merchandise payment was recorded. Review fulfillment and reconciliation in private TB3 HQ. https://tb3.online/tarris/future",
      }),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw Error("Order notification transport rejected");
    }
    const result = await response.json() as { id?: unknown };
    if (typeof result.id !== "string" || !result.id) throw Error("Order notification acceptance not confirmed");
  };
}

export async function reconcileTb3PaidNotices(
  ledger: PayPalLedger, id: string, send: Send, now: () => number,
) {
  function paid(row: PayPalIntent | null): row is PayPalIntent {
    return row?.mode === "live" && row.state === "paid" && Boolean(row.captureId && row.paypalId);
  }
  // Commit the start time before the first provider call. A replay after an
  // ambiguous send uses the same key within the provider's 24-hour window.
  await ledger.lock(id, async (row, save) => {
    if (paid(row) && !row.paymentNotices) await save({ ...row, paymentNotices: { startedAt: now() } });
  });
  let pending = false;
  for (const recipient of recipients) {
    try {
      await ledger.lock(id, async (row, save) => {
        if (!paid(row) || !row.paymentNotices || row.paymentNotices[recipient]) return;
        const elapsed = now() - row.paymentNotices.startedAt;
        if (elapsed < 0 || elapsed >= retryWindowMs) return;
        await send(recipient, row);
        await save({ ...row, paymentNotices: { ...row.paymentNotices, [recipient]: true } });
      });
    } catch {
      pending = true;
    }
  }
  if (pending) throw Error("One or more payment notifications await delivery");
}
