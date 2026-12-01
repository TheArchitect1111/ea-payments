import { createHash, timingSafeEqual } from "node:crypto";

/** Dedicated operator credential for the read-only OAuth diagnostic.
 * Never use this to authorize checkout, refunds, or other admin actions.
 */
export function verifyTb3PayPalOAuthOperatorToken(
  supplied: string | null,
  configured: string | undefined,
): boolean {
  if (
    !supplied || !configured ||
    supplied.length < 43 || supplied.length > 128 ||
    configured.length < 43 || configured.length > 128 ||
    !/^[A-Za-z0-9_-]+$/.test(supplied) ||
    !/^[A-Za-z0-9_-]+$/.test(configured)
  ) return false;
  const left = createHash("sha256").update(supplied, "utf8").digest();
  const right = createHash("sha256").update(configured, "utf8").digest();
  return timingSafeEqual(left, right);
}
