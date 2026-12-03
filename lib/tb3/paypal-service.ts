import { createHash } from "node:crypto";
import {
  CheckoutInput,
  cents,
  dollars,
  type PayPalIntent,
  type PayPalLedger,
  type PayPalObject,
  type Lines,
} from "./paypal-types";
import type { PayPalConfig } from "./paypal-config";
import { reconcileTb3PaidNotices } from "./paypal-notifications";
import { canConfirmTb3PrintfulOrder } from "./fulfillment-approval";
import {
  revalidatePrintfulDraft,
  sandboxPayPalQuote,
} from "./paypal-fulfillment-safety";

const hash = (x: unknown) =>
  createHash("sha256").update(JSON.stringify(x)).digest("hex");
const idOK = (x: unknown): x is string =>
  typeof x === "string" && /^[A-Za-z0-9]{6,64}$/.test(x);
export type PayPalPorts = {
  ledger: PayPalLedger;
  resolveCart: (input: unknown) => Lines;
  request: (
    path: string,
    method?: "GET" | "POST",
    body?: unknown,
    requestId?: string,
  ) => Promise<PayPalObject>;
  quote: (
    lines: Lines,
    recipient: PayPalIntent["recipient"],
  ) => Promise<{ shipping: number; tax: number; shippingMethod: string }>;
  printful: (path: string, init?: RequestInit) => Promise<PayPalObject>;
  autoConfirm: boolean;
  fundingVerified: boolean;
  costCap: number;
  commerceEnabled?: () => boolean;
  notifyOrder?: Parameters<typeof reconcileTb3PaidNotices>[2];
  approval?: () => {
    autoConfirm: boolean;
    fundingVerified: boolean;
    costCap: number;
  };
  now?: () => number;
};
const normalize = (x: unknown) =>
  String(x || "")
    .trim()
    .toUpperCase();
export function paypalService(config: PayPalConfig, ports: PayPalPorts) {
  const printful = async (path: string, init?: RequestInit) => {
    if (config.mode !== "live") throw Error("Sandbox cannot access Printful");
    if (ports.commerceEnabled?.() !== true)
      throw Error("TB3 commerce is disabled");
    return ports.printful(path, init);
  };
  const approved = (cost: PayPalObject, row: PayPalIntent) => {
    const policy = ports.approval?.() || ports;
    return canConfirmTb3PrintfulOrder({
      isProduction: config.mode === "live",
      ownerApproved: policy.autoConfirm,
      fundingVerified: policy.fundingVerified,
      capCents: policy.costCap,
      cost: cost?.total,
      currency: cost?.currency,
      merchandiseSubtotalCents: row.subtotal,
    });
  };
  const now = ports.now || Date.now;
  async function paidResult(id: string, webhook = false, reconciledFulfillment?: PayPalIntent["fulfillment"]) {
    const fulfillment = reconciledFulfillment ?? await fulfill(id);
    if (config.mode === "live" && ports.notifyOrder) {
      try {
        await reconcileTb3PaidNotices(ports.ledger, id, ports.notifyOrder, now);
      } catch {
        console.warn("TB3 paid order notification pending");
        if (webhook) throw Error("Paid order notification pending retry");
      }
    }
    return { status: "paid", fulfillment };
  }
  const localId = (token: string) =>
    hash([config.mode, config.merchantId, token]);
  function provenance(row: PayPalIntent) {
    if (
      row.tenant !== "tarris" ||
      row.mode !== config.mode ||
      row.merchantId !== config.merchantId
    )
      throw Error("Order tenant mismatch");
  }
  function active(row: PayPalIntent) {
    if (
      now() - Date.parse(row.createdAt) > 30 * 60 * 1000 ||
      now() < Date.parse(row.createdAt)
    )
      throw Error("Checkout expired");
  }
  function unit(order: PayPalObject, row: PayPalIntent) {
    if (
      order.id !== row.paypalId ||
      order.intent !== "CAPTURE" ||
      !Array.isArray(order.purchase_units) ||
      order.purchase_units.length !== 1
    )
      throw Error("PayPal order mismatch");
    const u = order.purchase_units[0];
    if (
      u.payee?.merchant_id !== row.merchantId ||
      u.custom_id !== row.id ||
      u.invoice_id !== "tb3pp_" + row.id ||
      u.reference_id !== "tarris" ||
      u.amount?.currency_code !== "USD" ||
      cents(u.amount.value) !== row.total
    )
      throw Error("PayPal merchant or amount mismatch");
    const breakdown = u.amount.breakdown;
    for (const [key, amount] of [
      ["item_total", row.subtotal],
      ["shipping", row.shipping],
      ["tax_total", row.tax],
    ] as const)
      if (
        breakdown?.[key]?.currency_code !== "USD" ||
        cents(breakdown[key].value) !== amount
      )
        throw Error("PayPal breakdown mismatch");
    const address = u.shipping?.address;
    const expected = {
      address_line_1: row.recipient.address1,
      address_line_2: row.recipient.address2 || "",
      admin_area_2: row.recipient.city,
      admin_area_1: row.recipient.state_code,
      postal_code: row.recipient.zip,
      country_code: row.recipient.country_code,
    };
    if (
      !address ||
      normalize(u.shipping?.name?.full_name) !==
        normalize(row.recipient.name) ||
      Object.entries(expected).some(
        ([k, v]) => normalize(address[k]) !== normalize(v),
      )
    )
      throw Error("PayPal delivery address mismatch");
    return u;
  }
  async function verified(row: PayPalIntent) {
    if (!row.paypalId) throw Error("Provider order unavailable");
    const order = await ports.request("/v2/checkout/orders/" + row.paypalId);
    const u = unit(order, row);
    const captures = u.payments?.captures;
    if (
      order.status !== "COMPLETED" ||
      !Array.isArray(captures) ||
      captures.length !== 1
    )
      return null;
    const capture = captures[0];
    if (capture.status !== "COMPLETED") return null;
    if (
      !idOK(capture.id) ||
      capture.final_capture !== true ||
      capture.amount?.currency_code !== "USD" ||
      cents(capture.amount.value) !== row.total
    )
      throw Error("PayPal capture mismatch");
    const current = await ports.request("/v2/payments/captures/" + capture.id);
    if (
      current.id !== capture.id ||
      current.status !== "COMPLETED" ||
      current.final_capture !== true ||
      current.amount?.currency_code !== "USD" ||
      cents(current.amount.value) !== row.total ||
      current.supplementary_data?.related_ids?.order_id !== row.paypalId
    )
      throw Error("PayPal capture not settled or reversed");
    if (row.captureId && row.captureId !== capture.id)
      throw Error("Capture identity changed");
    return capture.id as string;
  }
  async function create(raw: unknown) {
    const input = CheckoutInput.parse(raw);
    const id = localId(input.checkoutToken),
      lines = ports.resolveCart(input.cart);
    const inputHash = hash([input.email, input.recipient, lines]);
    await ports.ledger.lock(id, async (existing, save) => {
      let row = existing;
      if (row) {
        provenance(row);
        if (row.inputHash !== inputHash)
          throw Error("Checkout identity conflict");
        if (row.paypalId)
          return { orderId: row.paypalId, total: dollars(row.total) };
        active(row);
      } else {
        const q =
            config.mode === "sandbox"
              ? sandboxPayPalQuote()
              : await ports.quote(lines, input.recipient),
          subtotal = lines.reduce((n, x) => n + x.unitAmount * x.quantity, 0);
        const total = subtotal + q.shipping + q.tax;
        if (
          ![subtotal, q.shipping, q.tax, total].every(
            (n) => Number.isSafeInteger(n) && n >= 0 && n <= 100000000,
          ) ||
          total <= 0 ||
          !q.shippingMethod
        )
          throw Error("Invalid shipping or tax quote");
        row = {
          id,
          tenant: "tarris",
          mode: config.mode,
          merchantId: config.merchantId,
          inputHash,
          createdAt: new Date(now()).toISOString(),
          email: input.email,
          recipient: input.recipient,
          lines,
          subtotal,
          shipping: q.shipping,
          tax: q.tax,
          shippingMethod: q.shippingMethod,
          total,
          state: "creating",
          refundStatus: "none",
          refundTotalCents: 0,
          refundEventIds: [],
          fulfillment: "pending",
        };
        await save(row);
      }
    });
    return ports.ledger.lock(id, async (row, save) => {
      if (!row) throw Error("Durable intent required");
      provenance(row);
      active(row);
      if (row.paypalId)
        return { orderId: row.paypalId, total: dollars(row.total) };
      const made = await ports.request(
        "/v2/checkout/orders",
        "POST",
        {
          intent: "CAPTURE",
          purchase_units: [
            {
              reference_id: "tarris",
              custom_id: row.id,
              invoice_id: "tb3pp_" + row.id,
              payee: { merchant_id: row.merchantId },
              amount: {
                currency_code: "USD",
                value: dollars(row.total),
                breakdown: {
                  item_total: {
                    currency_code: "USD",
                    value: dollars(row.subtotal),
                  },
                  shipping: {
                    currency_code: "USD",
                    value: dollars(row.shipping),
                  },
                  tax_total: { currency_code: "USD", value: dollars(row.tax) },
                },
              },
              items: row.lines.map((x) => ({
                name: (x.name + " " + x.size).slice(0, 127),
                quantity: String(x.quantity),
                unit_amount: {
                  currency_code: "USD",
                  value: dollars(x.unitAmount),
                },
                category: "PHYSICAL_GOODS",
              })),
              shipping: {
                name: { full_name: row.recipient.name },
                address: {
                  address_line_1: row.recipient.address1,
                  ...(row.recipient.address2
                    ? { address_line_2: row.recipient.address2 }
                    : {}),
                  admin_area_2: row.recipient.city,
                  admin_area_1: row.recipient.state_code,
                  postal_code: row.recipient.zip,
                  country_code: "US",
                },
              },
            },
          ],
        },
        hash(["create", id]).slice(0, 32),
      );
      if (
        !idOK(made.id) ||
        !["CREATED", "PAYER_ACTION_REQUIRED", "APPROVED"].includes(made.status)
      )
        throw Error("Provider order creation unconfirmed");
      row = { ...row, paypalId: made.id, state: "created" };
      await save(row);
      return { orderId: made.id, total: dollars(row.total) };
    });
  }
  async function settle(id: string, expectedOrderId: string, completedCaptureId?: string) {
    return ports.ledger.lock(id, async (row, save) => {
      if (!row || row.paypalId !== expectedOrderId)
        throw Error("Order unavailable");
      provenance(row);
      if (row.state === "hold" || row.state === "refunded" || row.state === "failed" || row.refundStatus === "partial" || row.refundStatus === "review") throw Error("Payment requires review");
      const order = await ports.request("/v2/checkout/orders/" + row.paypalId);
      unit(order, row);
      if (!completedCaptureId && row.state !== "paid" && order.status === "APPROVED") {
        active(row);
        await ports.request(
          "/v2/checkout/orders/" + row.paypalId + "/capture",
          "POST",
          {},
          hash(["capture", id]).slice(0, 32),
        );
      }
      const captureId = await verified(row);
      if (!captureId) {
        if (row.state === "paid")
          throw Error("Previously paid capture requires review");
        return { paid: false, row };
      }
      if (completedCaptureId && captureId !== completedCaptureId)
        throw Error("Webhook capture identity mismatch");
      row = { ...row, captureId, state: "paid" };
      await save(row);
      return { paid: true, row };
    });
  }
  const externalId = (row: PayPalIntent) =>
    "tb3pp_" + hash([row.mode, row.merchantId, row.paypalId]).slice(0, 26);
  async function lookup(id: string): Promise<PayPalObject | null> {
    try {
      return await printful("/orders/@" + id);
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "status" in error &&
        error.status === 404
      )
        return null;
      throw error;
    }
  }
  function printfulIdentity(order: PayPalObject, row: PayPalIntent) {
    if (
      order.external_id !== externalId(row) ||
      !Number.isSafeInteger(order.id) ||
      !Array.isArray(order.items) ||
      order.items.length !== row.lines.length
    )
      throw Error("Printful identity mismatch");
    const expected = new Map(row.lines.map((x) => [x.variantId, x]));
    for (const item of order.items) {
      const x = expected.get(item.sync_variant_id);
      if (
        !x ||
        x.quantity !== item.quantity ||
        cents(String(item.retail_price)) !== x.unitAmount
      )
        throw Error("Printful lines mismatch");
      expected.delete(item.sync_variant_id);
    }
    if (
      expected.size ||
      order.shipping !== row.shippingMethod ||
      normalize(order.recipient?.email) !== normalize(row.email) ||
      Object.entries({
        ...row.recipient,
        address2: row.recipient.address2 || "",
      }).some(
        ([key, value]) =>
          normalize(order.recipient?.[key]) !== normalize(value),
      )
    )
      throw Error("Printful recipient mismatch");
  }
  async function fulfill(id: string) {
    const action = await ports.ledger.lock(id, async (row, save) => {
      if (!row || row.state !== "paid" || row.refundStatus === "partial" || row.refundStatus === "review")
        throw Error("Verified paid order required");
      provenance(row);
      if (!(await verified(row))) throw Error("Payment no longer completed");
      if (config.mode === "sandbox") {
        await save({ ...row, fulfillment: "simulated" });
        return { confirm: false, status: "simulated", printfulId: 0 };
      }
      let order = await lookup(externalId(row));
      if (!order) {
        try {
          order = await printful("/orders?confirm=false", {
            method: "POST",
            body: JSON.stringify({
              external_id: externalId(row),
              shipping: row.shippingMethod,
              recipient: { ...row.recipient, email: row.email },
              items: row.lines.map((x) => ({
                sync_variant_id: x.variantId,
                quantity: x.quantity,
                retail_price: dollars(x.unitAmount),
              })),
            }),
          });
        } catch (error) {
          order = await lookup(externalId(row));
          if (!order) throw error;
        }
      }
      if (!order) throw Error("Printful order unavailable");
      printfulIdentity(order, row);
      const accepted = [
        "pending",
        "inprocess",
        "fulfilled",
        "partial",
        "onhold",
      ].includes(order.status);
      if (accepted) {
        await save({ ...row, printfulId: order.id, fulfillment: "confirmed" });
        return { confirm: false, status: "confirmed", printfulId: order.id };
      }
      if (order.status !== "draft")
        throw Error("Printful order requires review");
      if (row.fulfillment === "confirming" || row.fulfillment === "review") {
        return { confirm: false, status: "review", printfulId: order.id };
      }
      const canConfirm = approved(order.costs, row);
      if (!canConfirm) {
        await save({ ...row, printfulId: order.id, fulfillment: "draft" });
        return { confirm: false, status: "draft", printfulId: order.id };
      }
      // Commit the intent BEFORE any irreversible Printful confirmation.
      await save({ ...row, printfulId: order.id, fulfillment: "confirming" });
      return { confirm: true, status: "confirming", printfulId: order.id };
    });
    if (!action.confirm) return action.status;
    try {
      return await ports.ledger.lock(id, async (row, save) => {
        if (
          !row ||
          row.state !== "paid" ||
          row.refundStatus === "partial" ||
          row.refundStatus === "review" ||
          row.fulfillment !== "confirming" ||
          !(await verified(row))
        )
          throw Error("Payment held or confirmation requires review");
        const fresh = await revalidatePrintfulDraft(
          row,
          action.printfulId,
          printful,
        );
        printfulIdentity(fresh, row);
        if (!approved(fresh.costs, row))
          throw Error("Current manufacturing cost or approval requires review");
        const result = await printful(
          "/orders/" + action.printfulId + "/confirm",
          { method: "POST" },
        );
        if (
          result.id !== action.printfulId ||
          !["pending", "inprocess", "fulfilled", "partial", "onhold"].includes(
            result.status,
          )
        )
          throw Error("Printful confirmation unverified");
        printfulIdentity(result, row);
        await save({ ...row, fulfillment: "confirmed" });
        return "confirmed";
      });
    } catch {
      await ports.ledger.lock(id, async (row, save) => {
        if (row && row.fulfillment === "confirming")
          await save({ ...row, fulfillment: "review" });
      });
      return "review";
    }
  }
  async function capture(checkoutToken: string, orderId: string) {
    if (!/^[a-f0-9]{64}$/.test(checkoutToken) || !idOK(orderId))
      throw Error("Invalid order identity");
    const settled = await settle(localId(checkoutToken), orderId);
    if (!settled.paid) return { status: "pending", fulfillment: "pending" };
    return paidResult(settled.row.id);
  }
  function linkedCaptureId(resource: PayPalObject) {
    for (const link of Array.isArray(resource.links) ? resource.links : []) {
      try {
        const u = new URL(link.href);
        const match = u.pathname.match(
          /^\/v2\/payments\/captures\/([A-Za-z0-9]{6,64})$/,
        );
        if (
          link.rel === "up" &&
          u.protocol === "https:" &&
          [
            "api.paypal.com",
            "api-m.paypal.com",
            "api.sandbox.paypal.com",
            "api-m.sandbox.paypal.com",
          ].includes(u.hostname) &&
          match
        )
          return match[1]!;
      } catch {
        /* Never fetch a webhook-supplied URL. */
      }
    }
    return "";
  }
  async function webhook(event: PayPalObject, reconciliationOnly = false) {
    const approved = event.event_type === "CHECKOUT.ORDER.APPROVED",
      completed = event.event_type === "PAYMENT.CAPTURE.COMPLETED";
    const refund = event.event_type === "PAYMENT.CAPTURE.REFUNDED";
    const reversed = event.event_type === "PAYMENT.CAPTURE.REVERSED";
    const denied = event.event_type === "PAYMENT.CAPTURE.DENIED" || event.event_type === "PAYMENT.CAPTURE.DECLINED";
    if (reconciliationOnly && approved) return { ignored: true };
    if (!approved && !completed && !reversed && !denied && !refund) return { ignored: true };
    const resource = event.resource || {},
      orderId = approved
        ? resource.id
        : resource.supplementary_data?.related_ids?.order_id;
    const linkedCapture = linkedCaptureId(resource);
    const row = await ports.ledger.find(
      idOK(orderId) ? orderId : "",
      linkedCapture ||
        (idOK(resource.capture_id)
          ? resource.capture_id
          : idOK(resource.id)
            ? resource.id
            : ""),
    );
    if (!row) return { ignored: true };
    provenance(row);
    if (refund) {
      const eventId = typeof event.id === "string" && /^[A-Za-z0-9_-]{6,128}$/.test(event.id) ? event.id : "";
      const legacyCaptureEvent = resource.id === row.captureId && !linkedCapture;
      if (!eventId || !row.captureId || (!legacyCaptureEvent && (linkedCapture !== row.captureId || !idOK(resource.id))))
        throw Error("Refund identity requires review");
      if (idOK(orderId) && orderId !== row.paypalId) throw Error("Refund order identity requires review");
      const capture = await ports.request("/v2/payments/captures/" + row.captureId);
      if (capture.id !== row.captureId || capture.amount?.currency_code !== "USD" || cents(capture.amount.value) !== row.total || !["PARTIALLY_REFUNDED", "REFUNDED"].includes(capture.status))
        throw Error("Refund settlement requires review");
      const full = capture.status === "REFUNDED";
      let cumulative: number | null = null;
      if (!legacyCaptureEvent) {
        const actual = await ports.request("/v2/payments/refunds/" + resource.id);
        if (actual.id !== resource.id || actual.status !== "COMPLETED" || linkedCaptureId(actual) !== row.captureId || actual.amount?.currency_code !== "USD" || cents(actual.amount.value) <= 0 || cents(actual.amount.value) > row.total)
          throw Error("Refund record requires verification");
        const total = actual.seller_payable_breakdown?.total_refunded_amount;
        if (total?.currency_code === "USD") {
          const value = cents(total.value);
          if (value < cents(actual.amount.value) || value > row.total)
            throw Error("Refund total requires verification");
          cumulative = value;
        }
      }
      await ports.ledger.lock(row.id, async (current, save) => {
        if (!current || current.captureId !== row.captureId) throw Error("Refund ledger identity changed");
        const seen = current.refundEventIds || [];
        if (seen.includes(eventId)) return;
        let amount: number | null = null;
        const explicit = resource.refund_amount?.value ?? resource.refund?.amount?.value;
        if (!full && legacyCaptureEvent && typeof explicit === "string") {
          try { amount = cents(explicit); } catch { amount = null; }
          if (resource.refund_amount?.currency_code && resource.refund_amount.currency_code !== "USD") amount = null;
          if (resource.refund?.amount?.currency_code && resource.refund.amount.currency_code !== "USD") amount = null;
        }
        const previous = current.refundTotalCents;
        const nextAmount = full || current.state === "refunded"
          ? current.total
          : cumulative !== null
            ? Math.max(previous ?? 0, cumulative)
            : amount === null || previous === null || amount <= 0 ? null : (previous || 0) + amount;
        const overRefunded = nextAmount !== null && nextAmount > current.total;
        await save({
          ...current,
          state: overRefunded ? "hold" : full || nextAmount === current.total ? "refunded" : "paid",
          refundStatus: overRefunded || nextAmount === null ? "review" : (full || nextAmount === current.total ? "refunded" : "partial"),
          refundTotalCents: overRefunded ? null : nextAmount,
          refundEventIds: [...seen, eventId].slice(-100),
          fulfillment: current.fulfillment === "confirmed" ? "confirmed" : (overRefunded || !full && nextAmount !== current.total ? "review" : current.fulfillment),
        });
      });
      return { held: true, refund: true };
    }
    if (denied) {
      if (!row.captureId || resource.id !== row.captureId) throw Error("Failed capture identity requires review");
      const actual = await ports.request("/v2/payments/captures/" + row.captureId);
      if (actual.id !== row.captureId || !["DECLINED", "FAILED"].includes(actual.status) || actual.amount?.currency_code !== "USD" || cents(actual.amount.value) !== row.total)
        throw Error("Failed capture requires PayPal verification");
      await ports.ledger.lock(row.id, async (current, save) => {
        if (current && current.captureId === row.captureId) await save({ ...current, state: "failed", fulfillment: "pending" });
      });
      return { failed: true };
    }
    if (reversed) {
      await ports.ledger.lock(row.id, async (current, save) => {
        if (current)
          await save({
            ...current,
            state: "hold",
            refundStatus: "review",
            fulfillment:
              current.fulfillment === "confirmed" ? "confirmed" : "review",
          });
      });
      return { held: true };
    }
    if (completed && !idOK(resource.id)) throw Error("Webhook capture identity mismatch");
    const settled = await settle(row.id, row.paypalId!, completed ? resource.id : undefined);
    if (!settled.paid) throw Error("Payment pending");
    return paidResult(row.id, true, reconciliationOnly ? settled.row.fulfillment : undefined);
  }
  async function cancel(checkoutToken: string, orderId: string) {
    if (!/^[a-f0-9]{64}$/.test(checkoutToken) || !idOK(orderId))
      throw Error("Invalid order identity");
    const result = await ports.ledger.lock(
      localId(checkoutToken),
      async (row, save) => {
        if (!row || row.paypalId !== orderId) throw Error("Order unavailable");
        provenance(row);
        if (row.state === "hold" || row.state === "refunded" || row.state === "failed" || row.refundStatus === "partial" || row.refundStatus === "review")
          return { status: "review", fulfillment: row.fulfillment };
        const paid = await verified(row);
        if (paid) {
          await save({ ...row, state: "paid", captureId: paid });
          return { status: "paid", fulfillment: row.fulfillment };
        }
        const current = await ports.request(
          "/v2/checkout/orders/" + row.paypalId,
        );
        const purchase = unit(current, row);
        if (
          current.status === "COMPLETED" ||
          purchase.payments?.captures?.length
        ) {
          return { status: "pending", fulfillment: row.fulfillment };
        }
        await save({ ...row, state: "hold" });
        return { status: "cancelled" };
      },
    );
    if (result.status === "paid") return paidResult(localId(checkoutToken));
    return result;
  }
  return { create, capture, cancel, webhook };
}
