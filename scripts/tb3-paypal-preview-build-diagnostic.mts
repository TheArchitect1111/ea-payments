/** Read-only OAuth credential diagnosis for TB3 scoped Preview build.
 * Never logs access tokens, client IDs, client secrets, response bodies, or headers.
 * Never creates a payment, order, capture or refund.
 */
const BRANCH = "release/tb3-independent-blockers-20261130";
const report = (status: string, extras: Record<string, unknown> = {}) =>
  console.log("TB3_PAYPAL_OAUTH_BUILD_DIAGNOSTIC " + JSON.stringify({ status, ...extras }));
if (process.env.VERCEL_ENV !== "preview" || process.env.VERCEL_GIT_COMMIT_REF !== BRANCH) {
  report("SKIPPED_OUT_OF_SCOPE");
} else {
  const mode = process.env.TB3_PAYPAL_ENV?.trim().toLowerCase();
  const clientId = process.env.TB3_PAYPAL_CLIENT_ID?.trim();
  const clientSecret = process.env.TB3_PAYPAL_CLIENT_SECRET?.trim();
  if (mode !== "live" && mode !== "sandbox") {
    report("ENVIRONMENT_NOT_CONFIGURED", { mode: "UNVERIFIED" });
  } else if (!clientId || !clientSecret) {
    report("CREDENTIALS_NOT_AVAILABLE_IN_PREVIEW", { mode, clientIdPresent: Boolean(clientId), clientSecretPresent: Boolean(clientSecret) });
  } else {
    const endpoint = mode === "live" ? "https://api-m.paypal.com/v1/oauth2/token" : "https://api-m.sandbox.paypal.com/v1/oauth2/token";
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: "Basic " + Buffer.from(clientId + ":" + clientSecret).toString("base64"),
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: "grant_type=client_credentials",
        cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
      });
      report(response.status === 200 ? "OAUTH_PASS" : response.status === 401 ? "INVALID_CLIENT_CREDENTIALS" : "OAUTH_PROVIDER_REJECTED", {
        mode, httpStatus: response.status,
      });
      // Deliberately do not read, parse, return or print the OAuth response/token.
      await response.body?.cancel();
    } catch {
      report("OAUTH_TRANSPORT_UNAVAILABLE", { mode });
    }
  }
}
