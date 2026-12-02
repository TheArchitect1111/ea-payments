import { z } from "zod";

const rule = z.strictObject({
  merchandiseRatePpm: z.number().int().min(0).max(1_000_000),
  shippingRatePpm: z.number().int().min(0).max(1_000_000),
});
const rules = z.record(z.string().regex(/^[A-Z]{2}:\d{5}(?:-\d{4})?$/), rule);
type TaxPolicy = { byDestination: z.infer<typeof rules>; noTaxStates: Set<string> };

export function tb3TaxPolicy(env: Record<string, string | undefined> = process.env): TaxPolicy | null {
  if (env.TB3_PAYPAL_TAX_POLICY_APPROVED !== "true") return null;
  try {
    const byDestination = rules.parse(env.TB3_PAYPAL_TAX_RULES ? JSON.parse(env.TB3_PAYPAL_TAX_RULES) : {});
    const noTaxStates = new Set((env.TB3_PAYPAL_NO_TAX_STATES ?? "").split(",").map((state) => state.trim()).filter(Boolean));
    if ([...noTaxStates].some((state) => !/^[A-Z]{2}$/.test(state))) return null;
    return Object.keys(byDestination).length || noTaxStates.size ? { byDestination, noTaxStates } : null;
  } catch {
    return null;
  }
}

export function tb3DestinationTaxRule(policy: TaxPolicy | null, state: string, zip: string) {
  if (!policy) throw Error("Approved destination tax calculation required");
  const exact = policy.byDestination[`${state}:${zip}`];
  // A ZIP+4 rule may cover only part of a postal area. A five-digit rule must
  // be approved for the entire five-digit area or omitted.
  const postal = policy.byDestination[`${state}:${zip.slice(0, 5)}`];
  if (exact ?? postal) return exact ?? postal!;
  if (policy.noTaxStates.has(state)) return { merchandiseRatePpm: 0, shippingRatePpm: 0 };
  throw Error("Approved destination tax calculation required");
}

export function tb3TaxCents(rates: z.infer<typeof rule>, subtotal: number, shipping: number) {
  if (![subtotal, shipping].every((amount) => Number.isSafeInteger(amount) && amount >= 0))
    throw Error("Invalid taxable amount");
  const scaled = BigInt(subtotal) * BigInt(rates.merchandiseRatePpm) + BigInt(shipping) * BigInt(rates.shippingRatePpm);
  return Number((scaled + BigInt(500_000)) / BigInt(1_000_000));
}
