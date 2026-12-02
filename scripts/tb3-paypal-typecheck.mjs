// Scoped verification: includes new routes/UI and their actual dependencies.
import ts from "typescript";
import fs from "node:fs";
import path from "node:path";
const config = ts.readConfigFile("tsconfig.json", ts.sys.readFile);
const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, ".");
function files(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((x) =>
      x.isDirectory()
        ? files(path.join(dir, x.name))
        : /\.(ts|tsx)$/.test(x.name)
          ? [path.join(dir, x.name)]
          : [],
    );
}
const sourceDirs = ["app/api/tb3", "app/tarris", "lib/tb3"];
const roots = [
  ...sourceDirs.flatMap(files),
  ...fs.readdirSync("tests").filter((file) => /^tb3-.*\.(test\.mts|spec\.ts)$/.test(file)).map((file) => `tests/${file}`),
  "app/api/chassis/[client]/contract/route.ts",
  "app/api/opportunities/create/route.ts",
  "app/portal/components/Tb3MerchSales.tsx",
  "scripts/tb3-paypal-migration-preflight.mts",
  "scripts/tb3-printful-preview-build-audit.mts",
  "scripts/tb3-printful-preview-cost-audit.mts",
  "scripts/tb3-printful-landed-cost-preview.mts",
  "scripts/tb3-verify-live-ledger.mts",
  "scripts/tb3-staged-production-preflight.mts",
  "scripts/tb3-notification-staged-probe.mts",
];
const program = ts.createProgram(roots, {
  ...parsed.options,
  incremental: false,
  noEmit: true,
});
const allDiagnostics = ts.getPreEmitDiagnostics(program);
const relevantFiles = new Set(roots.map((file) => file.replaceAll("\\", "/")));
const diagnostics = allDiagnostics.filter((diagnostic) => {
  const file = diagnostic.file ? path.relative(process.cwd(), diagnostic.file.fileName).replaceAll("\\", "/") : "";
  return relevantFiles.has(file);
});
process.stdout.write(
  ts.formatDiagnosticsWithColorAndContext(diagnostics, {
    getCanonicalFileName: (x) => x,
    getCurrentDirectory: () => process.cwd(),
    getNewLine: () => "\n",
  }),
);
console.log(`PayPal/TB3 diagnostics: ${diagnostics.length}; unrelated repository dependency diagnostics: ${allDiagnostics.length - diagnostics.length}`);
process.exitCode = diagnostics.length ? 1 : 0;
