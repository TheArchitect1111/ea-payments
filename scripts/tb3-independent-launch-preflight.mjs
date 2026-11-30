#!/usr/bin/env node
/**
 * TB3 independent launch readiness, no payments and no provider writes.
 * Run from the repository root: node scripts/tb3-independent-launch-preflight.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const reportDir = path.join(root, "artifacts", "tb3");
fs.mkdirSync(reportDir, { recursive: true });
const checks = [];
function check(name, ok, detail = "") {
  checks.push({ name, status: ok ? "PASS" : "BLOCKED", detail });
  console.log(`${ok ? "PASS" : "BLOCKED"}: ${name}${detail ? " — " + detail : ""}`);
}
function read(relative) { return fs.readFileSync(path.join(root, relative), "utf8"); }
function run(name, command, args) {
  const start = Date.now();
  const result = spawnSync(command, args, { cwd: root, encoding: "utf8", maxBuffer: 32 * 1024 * 1024, shell: process.platform === "win32" });
  const ok = result.status === 0 && !result.error;
  check(name, ok, `exit=${result.status ?? "unknown"}, duration=${Math.round((Date.now() - start) / 1000)}s`);
  if (!ok) console.error((result.stderr || result.stdout || String(result.error)).slice(-3000));
}

const manifest = JSON.parse(read("public/tb3/merch/manifest.json"));
const ids = new Set();
const variantIds = new Set();
for (const product of manifest) {
  ids.add(product.printfulProductId);
  for (const variant of product.variants ?? []) variantIds.add(variant.id);
}
const totalVariants = manifest.reduce((sum, x) => sum + (x.variants?.length ?? 0), 0);
check("Catalog 14 distinct Printful products", manifest.length === 14 && ids.size === 14);
check("Catalog 82 distinct mapped variants", totalVariants === 82 && variantIds.size === 82);
check("No Bonfire product fulfillment", manifest.every(x => x.provider === "printful"));
const verified = manifest.filter(x => x.fulfillmentMappingVerified === true).length;
check("Fulfillment mappings explicitly verified", verified === manifest.length, `${verified}/${manifest.length}`);
check("Public store remains safely gated before launch", read("app/tarris/page.tsx").includes("COMING SOON"));
check("Commerce runtime requires approved tax policy", read("lib/tb3/paypal-runtime.ts").includes('TB3_PAYPAL_TAX_POLICY_APPROVED'));
check("Commerce runtime requires supplier funding approval", read("lib/tb3/paypal-runtime.ts").includes('TB3_PRINTFUL_FUNDING_VERIFIED'));
check("Commerce runtime requires persistent ledger", read("lib/tb3/paypal-runtime.ts").includes("paypalDatabaseUrl()"));
check("Commerce runtime requires verified catalog", read("lib/tb3/paypal-runtime.ts").includes('TB3_PRINTFUL_CATALOG_VERIFIED'));
check("OAuth diagnostic uses production-only control", read("lib/tb3/paypal-oauth-diagnostic.ts").includes('production') && read("lib/tb3/paypal-oauth-diagnostic.ts").includes('DIAGNOSTIC_DISABLED'));
console.log("\nExecuting local regression tests (no live payment or Printful order)...");
run("PayPal payment regression suite", "node", ["--import", "tsx", "--test", "tests/tb3-paypal.test.mts"]);
run("TB3 commerce and HQ suite", "npm", ["run", "test:tb3-commerce-hq"]);
run("TB3 brick wire suite", "npm", ["run", "test:tb3-brick-wire"]);
run("Production build", "npm", ["run", "build"]);

const pending = [
  "PayPal Live OAuth: previously returned 401 INVALID_CLIENT_CREDENTIALS; requires account-owner credential correction",
  "Live merchant ID and webhook ID: not present in Production; verify these are Live values",
  "Printful product availability, files/placements and funding: independent provider confirmation and funding authority still required",
  "TB3 Product catalog: only mark fulfillmentMappingVerified true with evidence for each eligible product",
  "TB3 tax policy and supported destinations: independent authorized review required",
  "Live database migration, tenancy and ledger: hosted acceptance not demonstrated",
  "Refund, webhook, receipt and Printful manufacturing: live acceptance not demonstrated",
  "Public checkout: Coming Soon; do not enable before all release gates pass",
];
const report = {
  generatedAt: new Date().toISOString(),
  branch: spawnSync("git", ["branch", "--show-current"], { cwd: root, encoding: "utf8" }).stdout?.trim(),
  checks,
  pending,
  offlineCertification: checks.filter(x => !x.name.startsWith("Fulfillment mappings")).every(x => x.status === "PASS"),
  liveLaunchCertified: false,
};
const out = path.join(reportDir, "tb3-independent-launch-preflight.json");
fs.writeFileSync(out, JSON.stringify(report, null, 2) + "\n");
console.log("\n" + JSON.stringify({ pass: checks.filter(x => x.status === "PASS").length, blocked: checks.filter(x => x.status === "BLOCKED").length, report: path.relative(root, out), liveLaunchCertified: false }, null, 2));
if (checks.some(x => x.status === "BLOCKED" && x.name !== "Fulfillment mappings explicitly verified")) process.exitCode = 1;
