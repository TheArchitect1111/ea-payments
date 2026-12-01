import type { NextRequest } from "next/server";
import { authorize } from "@/lib/tb3/server";
import { tb3MerchCatalog } from "@/lib/tb3/merch-catalog";
import { auditTb3PrintfulCatalog, type Tb3PrintfulSyncProduct } from "@/lib/tb3/printful-catalog-audit";
import { tb3Printful } from "@/lib/tb3/printful-client";
import { verifyTb3PrintfulDiagnosticToken } from "@/lib/tb3/printful-diagnostic-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const BRANCH = "release/tb3-independent-blockers-20261130";
const respond = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
});

// Read-only Preview audit: no POST, Printful order, catalog write, or checkout activation.
export async function GET(request: NextRequest) {
  if (process.env.VERCEL_ENV !== "preview" || process.env.VERCEL_GIT_COMMIT_REF !== BRANCH)
    return respond({ status: "NOT_FOUND" }, 404);
  const supplied = request.headers.get("x-tb3-printful-diagnostic-token");
  if (supplied !== null) {
    if (!verifyTb3PrintfulDiagnosticToken(supplied, process.env.TB3_PRINTFUL_DIAGNOSTIC_TOKEN_SHA256))
      return respond({ status: "UNAUTHORIZED" }, 401);
  } else {
    try { await authorize(request, false); }
    catch { return respond({ status: "UNAUTHORIZED" }, 403); }
  }
  if (!process.env.PRINTFUL_API_KEY?.trim())
    return respond({ status: "KEY_UNAVAILABLE" }, 503);
  try {
    const results = new Map<number, Tb3PrintfulSyncProduct>();
    // Requests only existing product metadata and artwork status, never customer data or orders.
    for (const product of tb3MerchCatalog) {
      const remote = await tb3Printful<Tb3PrintfulSyncProduct>(
        "/store/products/" + product.printfulProductId, { method: "GET" });
      results.set(product.printfulProductId, remote);
    }
    const audit = auditTb3PrintfulCatalog(tb3MerchCatalog, results);
    return respond({ status: audit.readyToReview ? "MAPPINGS_VERIFIED" : "REVIEW_REQUIRED", ...audit });
  } catch {
    return respond({ status: "PROVIDER_VERIFICATION_FAILED" }, 502);
  }
}
