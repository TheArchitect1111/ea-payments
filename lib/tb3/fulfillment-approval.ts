/** TB3 fulfillment approval is intentionally pure so sandbox tests run the
 * exact gate used by the TB3 PayPal fulfillment. No network or charging here. */
export type FulfillmentApproval = {
  isProduction: boolean;
  ownerApproved: boolean;
  fundingVerified: boolean;
  capCents: number;
  cost: string | number | null | undefined;
  currency: string | undefined;
  merchandiseSubtotalCents: number;
};
export function printfulUsdCents(value: unknown): number | null {
  if (typeof value === 'number') {
    const scaled = value * 100;
    const rounded = Math.round(scaled);
    // JSON numeric sums can contain binary floating-point noise. A genuine
    // fraction of a cent must still fail the supplier cost gate.
    return value >= 0 && Number.isSafeInteger(rounded) &&
      Math.abs(scaled - rounded) <= 0.000001 ? rounded : null;
  }
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) ? cents : null;
}

export function canConfirmTb3PrintfulOrder(x: FulfillmentApproval): boolean {
  if (!x.isProduction || !x.ownerApproved || !x.fundingVerified) return false;
  if (!Number.isSafeInteger(x.capCents) || x.capCents <= 0) return false;
  if (x.currency?.toUpperCase() !== 'USD') return false;
  const costCents = printfulUsdCents(x.cost);
  return costCents !== null && costCents > 0 &&
    costCents <= x.capCents && costCents < x.merchandiseSubtotalCents;
}
