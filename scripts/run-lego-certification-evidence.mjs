#!/usr/bin/env node
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';

const root = process.cwd();
const inventory = JSON.parse(readFileSync(join(root, 'config/capability-inventory.json'), 'utf8'));
const contract = JSON.parse(readFileSync(join(root, 'config/module-certification-contract.json'), 'utf8'));
const ledger = JSON.parse(readFileSync(join(root, 'config/module-certification-evidence.json'), 'utf8'));
const registrySource = readFileSync(join(root, 'lib/modules/registry.ts'), 'utf8');
const syncMetadata = JSON.parse(readFileSync(join(root, 'vendor/.platform-sync-meta.json'), 'utf8'));
const registryMatch = registrySource.match(/export const MODULE_IDS = \[([\s\S]*?)\] as const;/);
const registryIds = registryMatch ? [...registryMatch[1].matchAll(/'([^']+)'/g)].map((match) => match[1]) : [];
const inventoryIds = inventory.modules.map((module) => module.id);
const certifiedModules = inventory.modules.filter((module) => module.assemblyStatus === 'certified');
const certificates = ledger.certificates ?? [];
const certificatesById = new Map(certificates.map((certificate) => [certificate.moduleId, certificate]));
const requiredClasses = contract.requiredEvidenceClasses ?? [];
const failures = [];
const uniqueTests = new Set();
for (const certificate of certificates) {
  for (const evidence of Object.values(certificate.evidence ?? {})) {
    for (const test of evidence.tests ?? []) uniqueTests.add(test);
  }
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function hashRows(rows) {
  const hash = createHash('sha256');
  for (const row of [...rows].sort((a, b) => a.path.localeCompare(b.path))) {
    hash.update(row.path);
    hash.update('\0');
    hash.update(row.hash);
    hash.update('\0');
  }
  return hash.digest('hex');
}

function duplicates(values) {
  const seen = new Set();
  const repeated = new Set();
  for (const value of values) {
    if (seen.has(value)) repeated.add(value);
    seen.add(value);
  }
  return [...repeated].sort();
}

function setDifference(left, right) {
  const rightSet = new Set(right);
  return left.filter((value) => !rightSet.has(value)).sort();
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).trim();
const sourceCommit = git('rev-parse', 'HEAD');
const gitTree = git('rev-parse', 'HEAD^{tree}');
// Only a single-parent, ledger-only follow-up can attest its parent.
// Historical commits and mixed source/evidence changes never qualify.
const ledgerPath = 'config/module-certification-evidence.json';
const parents = git('show','-s','--format=%P','HEAD').split(' ');
const detached = parents.length === 1 && parents[0] &&
  git('diff','--no-renames','--name-only',parents[0],sourceCommit) === ledgerPath;
const implementationCommit = detached ? parents[0] : sourceCommit;
const implementationTree = detached ? git('rev-parse',implementationCommit+'^{tree}') : gitTree;
if (detached) {
  const previous = JSON.parse(git('show', implementationCommit + ':' + ledgerPath));
  const contractRows = rows => rows.map(({sourceCommit,sourceFingerprint,evidenceFingerprint,...rest}) => rest);
  if (JSON.stringify(contractRows(previous.certificates)) !== JSON.stringify(contractRows(certificates))) {
    failures.push('ledger:implementation-contract-changed');
  }
}
const expected = process.env.GITHUB_SOURCE_COMMIT || process.env.GITHUB_SHA;
if (expected && expected !== sourceCommit) failures.push('source-commit:checkout-mismatch');
const dirty = () => Boolean(git('status','--porcelain','--untracked-files=no') ||
  git('ls-files','--others','--exclude-standard','--','app','lib','src','vendor','tests','scripts','config','.github','supabase'));
if (dirty()) failures.push('source:dirty-before');
if (inventoryIds.length !== 23 || certifiedModules.length !== 23 || certificates.length !== 23 ||
    requiredClasses.length !== 10 || duplicates(requiredClasses).length || uniqueTests.size !== 31) failures.push('contract:unexpected-coverage');
if (!/^[a-f0-9]{40}$/i.test(sourceCommit)) failures.push('source-commit:invalid');

if (!registryMatch) failures.push('registry:unable-to-read-MODULE_IDS');
if (duplicates(registryIds).length) failures.push('registry:duplicate-ids:' + duplicates(registryIds).join(','));
if (duplicates(inventoryIds).length) failures.push('inventory:duplicate-ids:' + duplicates(inventoryIds).join(','));
if (duplicates(certificates.map((certificate) => certificate.moduleId)).length) {
  failures.push('certificates:duplicate-ids:' + duplicates(certificates.map((certificate) => certificate.moduleId)).join(','));
}
for (const id of setDifference(registryIds, inventoryIds)) failures.push('registry-missing-inventory:' + id);
for (const id of setDifference(inventoryIds, registryIds)) failures.push('inventory-missing-registry:' + id);
for (const id of setDifference(certifiedModules.map((module) => module.id), certificates.map((certificate) => certificate.moduleId))) {
  failures.push('certified-module-missing-certificate:' + id);
}

const trackedPaths = git('ls-files','-z','--cached','--others','--exclude-standard','--',
  'app','lib','src','vendor','config','scripts','tests','.github','supabase','package.json','package-lock.json','tsconfig.json')
  .split('\0').filter(Boolean);
const sourceRows = trackedPaths.map((path) => ({
  path: path.split(sep).join('/'),
  hash: sha256(readFileSync(join(root, path))),
}));
// Keep the ledger in the full audit, outside implementation fingerprints.
const sourceTreeFingerprint = hashRows(sourceRows.filter(row => row.path !== ledgerPath));

// Pin each standalone contract's own success line. An unrelated PASS is insufficient.
const completionLines = {
  "scripts/certify-blockers.mjs": "Exact Calendar, People and Discovery source/evidence verified",
  "scripts/test-canonical-ctp-intake.mjs": "PASS canonical-ctp-intake-contract",
  "scripts/test-capability-standard.mjs": "EA Capability Standard / Run 1 OK",
  "scripts/test-ctp-approve-reveal.mjs": "CTP approve/reveal checks: PASS",
  "scripts/test-ctp-portal-asset-gallery.mjs": "CTP portal asset gallery checks: PASS",
  "scripts/test-ctp-portal-bi.mjs": "CTP portal BI checks: PASS",
  "scripts/test-ctp-portal-documents.mjs": "CTP portal documents checks: PASS",
  "scripts/test-event-hub-mandatory-cert.mjs": "PASS event-hub-mandatory-cert",
  "scripts/test-factory-build-verification-gates.mjs": "factory build verification gates: PASS",
  "scripts/test-guide-orchestration.mjs": "All guide orchestration contracts passed.",
  "scripts/test-modular-assembly-run2.ts": "EA Modular Assembly Run 2 OK",
  "scripts/test-modular-assembly-run3.ts": "EA Modular Assembly Run 3 OK",
  "scripts/test-modular-assembly-run4.ts": "EA Modular Assembly Run 4 OK",
  "scripts/test-online-academy-chassis.mjs": "online academy chassis option ok",
  "scripts/test-organization-workspace-config.mjs": "PASS: test-organization-workspace-config",
  "scripts/test-portal-applications-cert.mjs": "PASS portal-applications-cert",
  "scripts/test-portal-hub-realism.mjs": "Portal hub realism (S4) contract checks passed.",
  "scripts/test-portal-intake-cert.mjs": "PASS portal-intake-cert",
  "scripts/test-portal-reports-cert.mjs": "PASS portal-reports-cert",
  "scripts/test-portal-scheduling-cert.mjs": "PASS portal-scheduling-cert",
  "scripts/test-recovery-certification-contract.mjs": "Recovery Run 3 certification contract: PASS",
  "scripts/test-recovery-monitoring-contract.mjs": "Recovery monitoring contract passed (12/12).",
  "scripts/test-simplifi-orb-outcome-states-contract.mjs": "PASS simplifi-orb-outcome-states-contract",
  "scripts/test-simplifi-os-foundation.mjs": "OK simplifi-os foundation contract",
  "scripts/test-simplifi-os-phase1-ask-intel.mjs": "OK simplifi-os phase1 ask+intel contract",
  "scripts/test-simplifi-p0-capture-success.mjs": "OK simplifi P0 capture-success + intelligence surface contract",
  "scripts/test-tenant-release-safety.mjs": "EA Tenant Release Safety: PASS",
  "scripts/test-tenant-safety.mjs": "Tenant safety checks passed.",
  "scripts/test-website-publish-gate.mjs": "PASS website-publish-gate-contract"
};
function standaloneComplete(path, stdout) {
  if (path !== 'scripts/test-blockers-ui.mjs') {
    return Boolean(completionLines[path]) && stdout.split(/\r?\n/).includes(completionLines[path]);
  }
  try {
    const {status, proof} = JSON.parse(stdout);
    return status === 'PASS' && proof.length === 6 &&
      ['calendar','people','discovery'].every(module => [390,1440].every(width =>
        proof.some(row => row.module === module && row.width === width && row.render === true &&
          row.submit === true && row.overflow === false && row.pageErrors === 0)));
  } catch { return false; }
}
const testResults = {};
for (const path of [...uniqueTests].sort()) {
  if (!existsSync(join(root, path))) {
    testResults[path] = { status: 'missing-file', exitCode: null, sourceHash: null, outputFingerprint: null };
    continue;
  }
  const sourceHash = sha256(readFileSync(join(root, path)));
  const args = /\.(?:ts|tsx|mts|cts)$/.test(path)
    ? ['--import', 'tsx', path]
    : [path];
  const nodeSuite = path === 'tests/blockers-certified.test.mts';
  if (nodeSuite) args.unshift('--test', '--test-reporter=tap');
  const startedAt = Date.now();
  const result = spawnSync(process.execPath, args, {
    cwd: root,
    encoding: 'utf8',
    timeout: 120_000,
    maxBuffer: 2 * 1024 * 1024,
    env: process.env,
  });
  const output = (result.stdout ?? '') + '\n' + (result.stderr ?? '');
  const metric = name => Number(output.match(new RegExp('^# '+name+' (\\d+)\\s*$','m'))?.[1] ?? -1);
  const counts = nodeSuite ? Object.fromEntries(['tests','pass','fail','skipped','todo','cancelled'].map(k => [k,metric(k)])) : null;
  // Standalone contracts emit completion markers, not individual assertion totals.
  const complete = nodeSuite
    ? counts.tests === 19 && counts.pass === 19 && counts.fail === 0 && counts.skipped === 0 && counts.todo === 0 && counts.cancelled === 0
    : standaloneComplete(path, result.stdout ?? '');
  const skipped = nodeSuite ? counts.skipped > 0 || counts.todo > 0 : /^(?:ok|not ok)\b.*#\s*(?:skip|todo)\b/im.test(output);
  testResults[path] = {
    status: result.error ? 'runner-error' : result.status === 0 && complete && !skipped ? 'passed' : 'failed',
    counts, complete, skipped, completionLine: completionLines[path] ?? null, command: ['node', ...args],
    diagnostic: output.match(/Cannot find (?:package|module) '[\w@./-]+'|calendar:source changed|AssertionError|ERR_MODULE_NOT_FOUND/)?.[0] ?? null,
    exitCode: result.status ?? null,
    signal: result.signal ?? null,
    durationMs: Date.now() - startedAt,
    sourceHash,
    outputFingerprint: sha256(output),
    errorCode: result.error?.code ?? null,
  };
  if (testResults[path].status !== 'passed') {
    console.error('[evidence-test-failed]', path, testResults[path].diagnostic);
  }
}

const allTestFilesPassed = Object.values(testResults).every((result) => result.status === 'passed');
if (!allTestFilesPassed) failures.push('evidence-tests:not-all-passed');

const modules = certifiedModules.map((module) => {
  const certificate = certificatesById.get(module.id);
  const moduleTests = new Set();
  const classBindings = {};
  for (const evidenceClass of requiredClasses) {
    const paths = certificate?.evidence?.[evidenceClass]?.tests ?? [];
    classBindings[evidenceClass] = paths.map((path) => ({
      path,
      status: testResults[path]?.status ?? (existsSync(join(root, path)) ? 'not-run' : 'missing-file'),
    }));
    for (const path of paths) moduleTests.add(path);
  }

  const moduleTestResults = [...moduleTests].sort().map((path) => ({ path, ...(testResults[path] ?? { status: 'missing-file' }) }));
  const evidenceByClassIsExplicit =
    certificate?.evidenceClassTests &&
    Object.keys(certificate.evidenceClassTests).length === requiredClasses.length &&
    Object.keys(certificate.evidence ?? {}).length === requiredClasses.length &&
    requiredClasses.every((evidenceClass) => Array.isArray(certificate.evidenceClassTests[evidenceClass]) &&
      certificate.evidenceClassTests[evidenceClass].length > 0 &&
      !duplicates(certificate.evidenceClassTests[evidenceClass]).length &&
      JSON.stringify([...certificate.evidenceClassTests[evidenceClass]].sort()) ===
        JSON.stringify(classBindings[evidenceClass].map(({path}) => path).sort()));
  // The Calendar, People, and Discovery certificates predate this runner and
  // carry an explicit source-file boundary verified by scripts/certify-blockers.mjs.
  const moduleSourceFingerprint = certificate?.sourceFiles?.length
    ? sha256(JSON.stringify({
        module,
        files: certificate.sourceFiles.map((path) => [
          path,
          sha256(readFileSync(join(root, path))),
        ]),
      }))
    : sha256(JSON.stringify({
        module,
        sourceTreeFingerprint,
        packageHashes: syncMetadata.packageHashes,
      }));
  // Preserve the established pinned evidence recipe for those certificates;
  // execution status and output hashes remain recorded in moduleTestResults below.
  const evidenceFingerprint = certificate?.sourceFiles?.length
    ? sha256(JSON.stringify([
        'tests/blockers-certified.test.mts',
        'scripts/test-blockers-ui.mjs',
        'scripts/test-people-adversarial.mts',
        'tests/fixtures/chassis-ports.ts',
      ].map((path) => [path, sha256(readFileSync(join(root, path)))])))
    : sha256(JSON.stringify({
        requiredClasses,
        classBindings: Object.fromEntries(requiredClasses.map(key => [key,classBindings[key].map(({path})=>path)])),
        tests: moduleTestResults.map(({ path, sourceHash }) => ({ path, sourceHash })),
      }));
  const blockers = [];
  if (!certificate) blockers.push('missing-certificate');
  if (certificate?.status !== 'certified') blockers.push('certificate-status-not-certified');
  if (certificate?.moduleVersion !== module.version) blockers.push('module-version-mismatch');
  if (!/^[a-f0-9]{40}$/i.test(certificate?.sourceCommit ?? '')) blockers.push('missing-or-invalid-source-commit');
  if (certificate?.sourceCommit !== implementationCommit) blockers.push('source-commit-mismatch');
  if (!/^[a-f0-9]{64}$/i.test(certificate?.sourceFingerprint ?? '')) blockers.push('missing-or-placeholder-source-fingerprint');
  if (certificate?.sourceFingerprint !== moduleSourceFingerprint) blockers.push('source-fingerprint-mismatch');
  if (!/^[a-f0-9]{64}$/i.test(certificate?.evidenceFingerprint ?? '')) blockers.push('missing-or-placeholder-evidence-fingerprint');
  if (certificate?.evidenceFingerprint !== evidenceFingerprint) blockers.push('evidence-fingerprint-mismatch');
  if (!evidenceByClassIsExplicit) blockers.push('missing-class-specific-test-mapping');
  if (moduleTestResults.some((result) => result.status !== 'passed')) blockers.push('module-evidence-test-failed');

  return {
    moduleId: module.id,
    moduleVersion: module.version,
    assemblyStatus: module.assemblyStatus,
    legacyCertificateStatus: certificate?.status ?? 'missing',
    sourceFingerprint: moduleSourceFingerprint,
    evidenceFingerprint, // Output fingerprints stay in per-run testResults.
    bindingFingerprint: sha256(JSON.stringify([implementationTree,sourceTreeFingerprint,module.id,
      requiredClasses.map(key => [key,classBindings[key].map(({path}) => [path,testResults[path]?.sourceHash])])])),
    evidenceClasses: Object.fromEntries(requiredClasses.map((evidenceClass) => [
      evidenceClass,
      {
        testCount: classBindings[evidenceClass].length,
        results: classBindings[evidenceClass],
        explicitMapping: Array.isArray(certificate?.evidenceClassTests?.[evidenceClass]),
      },
    ])),
    testResults: moduleTestResults,
    status: blockers.length ? 'BLOCKED' : 'CERTIFIED',
    blockers,
  };
});

if (dirty() || git('rev-parse','HEAD') !== sourceCommit ||
    sourceRows.some(({path,hash}) => !existsSync(path) || sha256(readFileSync(path)) !== hash)) failures.push('source:changed-or-dirty-after');
if (failures.length) for (const module of modules) {
  module.status = 'BLOCKED';
  module.blockers.push('global-evidence-failure');
}
const report = {
  schemaVersion: 2,
  generatedAt: new Date().toISOString(),
  workflow: {
    runId: process.env.GITHUB_RUN_ID ?? null,
    runAttempt: process.env.GITHUB_RUN_ATTEMPT ?? null,
    event: process.env.GITHUB_EVENT_NAME ?? 'local',
  },
  source: {
    repository: process.env.GITHUB_REPOSITORY ?? 'TheArchitect1111/ea-payments',
    commit: sourceCommit,
    implementationCommit, implementationTree, ledgerOnlyFollowup: Boolean(detached),
    branch: process.env.GITHUB_REF_NAME ?? null,
    dirty: dirty(), gitTree, sourceRows,
    sourceTreeFingerprint,
    sourceFileCount: sourceRows.length,
  },
  platformPackages: {
    repository: syncMetadata.source.repository,
    sourceCommit: syncMetadata.source.commit,
    packageHashes: syncMetadata.packageHashes,
  },
  moduleIds: {
    registryCount: registryIds.length,
    inventoryCount: inventoryIds.length,
    certifiedInventoryCount: certifiedModules.length,
    certificateCount: certificates.length,
    registryMissingInventory: setDifference(registryIds, inventoryIds),
    inventoryMissingRegistry: setDifference(inventoryIds, registryIds),
  },
  testSummary: {
    uniqueFiles: Object.keys(testResults).length,
    passed: Object.values(testResults).filter((result) => result.status === 'passed').length,
    failed: Object.values(testResults).filter((result) => result.status === 'failed' || result.status === 'runner-error').length,
    missing: Object.values(testResults).filter((result) => result.status === 'missing-file').length,
  },
  modules,
  status: modules.every((module) => module.status === 'CERTIFIED') && failures.length === 0 ? 'PASS' : 'BLOCKED',
  failures,
};

const bytes = JSON.stringify(report, null, 2) + '\n';
const outputPath = join(root, 'artifacts/lego-certification', sourceCommit + '-' + sha256(bytes) + '.json');
mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, bytes, {flag:'wx'});
console.log(JSON.stringify({
  status: report.status,
  sourceCommit,
  modules: modules.length,
  certified: modules.filter((module) => module.status === 'CERTIFIED').length,
  blocked: modules.filter((module) => module.status === 'BLOCKED').length,
  tests: report.testSummary,
  reportPath: relative(root, outputPath),
  // Candidate fingerprints are not certificates; strict execution fails unless every test passes and the ledger matches.
  candidateBindings: modules.map(({moduleId,sourceFingerprint,evidenceFingerprint,blockers})=>({moduleId,sourceFingerprint,evidenceFingerprint,blockers})),
}, null, 2));

if (process.argv.includes('--strict') && report.status !== 'PASS') process.exit(1);
