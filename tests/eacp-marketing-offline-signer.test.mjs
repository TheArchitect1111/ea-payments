import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { createMarketingReviewerRegistration, loadTrustedMarketingReviewers, verifyCandidateBoundMarketingApproval } from '../lib/eacp-marketing-review.mjs';
import { MARKETING_REVIEW_CHECKS } from '../lib/marketing-review-browser-crypto.mjs';

test('standalone offline HTML creates a reviewer-owned key and signs a v2 envelope accepted by EACP without network access', async () => {
  const htmlUrl = pathToFileURL(fileURLToPath(new URL('../docs/EA-GUARD-Mia-Offline-Signer.html', import.meta.url))).href;
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  const nonFileRequests = [];
  page.on('request', request => { if (!request.url().startsWith('file:')) nonFileRequests.push(request.url()); });
  try {
    await page.goto(htmlUrl);
    assert.equal(await page.evaluate(() => window.isSecureContext), true);
    const syntheticPassphrase = 'fictional-offline-review-passphrase-2026';
    await page.getByLabel(/Private-key passphrase \(16 characters minimum\)/).fill(syntheticPassphrase);
    await page.getByLabel('Confirm private-key passphrase').fill(syntheticPassphrase);
    const keyDownloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Create encrypted reviewer key' }).click();
    const keyDownload = await keyDownloadPromise;
    const encryptedKeyFile = await readFile(await keyDownload.path());
    const publicKeyPem = await page.getByLabel('Public reviewer key').inputValue();
    assert.match(publicKeyPem, /^-----BEGIN PUBLIC KEY-----/);
    assert.equal(encryptedKeyFile.toString('utf8').includes('PRIVATE KEY'), false);

    const reviewerId = 'fictional-mia@example.invalid';
    const keyId = 'fictional-marketing-review-key-v1';
    const launch = { id: 'launch-offline-signer-test-0001', releaseBinding: {
      repository: 'TheArchitect1111/ea-payments', branch: 'ea/offline-signer-test', commitSha: 'b'.repeat(40),
      deploymentId: 'dpl_offlinesigner01', deploymentUrl: 'https://ea-preview-synthetic.vercel.app',
      preparedBy: 'fictional-owner@example.invalid',
    } };
    const statement = {
      version: 'ea-guard-marketing-review/v2', reviewerId, keyId, launchId: launch.id, decision: 'approved',
      reviewedAt: new Date().toISOString(),
      candidate: {
        repository: launch.releaseBinding.repository, branch: launch.releaseBinding.branch,
        commitSha: launch.releaseBinding.commitSha, deploymentId: launch.releaseBinding.deploymentId,
        deploymentUrl: launch.releaseBinding.deploymentUrl,
      },
      review: { summary: 'Synthetic offline interoperability verification.', checks: MARKETING_REVIEW_CHECKS.map(item => ({ id: item.id, result: 'pass', note: '' })) },
    };
    await page.getByLabel('Unsigned v2 statement JSON').fill(JSON.stringify(statement));
    await page.locator('#key-file').setInputFiles({ name: 'synthetic-encrypted-key.json', mimeType: 'application/json', buffer: encryptedKeyFile });
    await page.getByLabel('Private-key passphrase', { exact: true }).fill(syntheticPassphrase);
    const trustedReviewers = loadTrustedMarketingReviewers({ EA_GUARD_MARKETING_TRUSTED_REVIEWERS_JSON: JSON.stringify([
      { reviewerId, keyId, publicKeyPem, active: true },
    ]) });
    const registeredReviewers = [createMarketingReviewerRegistration({ actorEmail: reviewerId, keyId, trustedReviewers })];
    const issueChecks = statement.review.checks.map((check, index) => index === 0 ? { ...check, result: 'needs-correction', note: 'Synthetic issue for decision compatibility.' } : check);
    for (const [decision, checks] of [['approved', statement.review.checks], ['rejected', issueChecks], ['revision-requested', issueChecks]]) {
      const currentStatement = { ...statement, decision, reviewedAt: new Date().toISOString(), review: { ...statement.review, checks } };
      await page.getByLabel('Unsigned v2 statement JSON').fill(JSON.stringify(currentStatement));
      await page.getByLabel('Private-key passphrase', { exact: true }).fill(syntheticPassphrase);
      const signedDownloadPromise = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Validate and sign decision' }).click();
      const signedDownload = await signedDownloadPromise;
      const envelope = JSON.parse((await readFile(await signedDownload.path())).toString('utf8'));
      assert.deepEqual(envelope.statement, currentStatement);
      const verified = verifyCandidateBoundMarketingApproval({ launch, attestation: envelope, actorEmail: reviewerId,
        registeredReviewers, trustedReviewers, now: new Date() });
      assert.equal(verified.statement.version, 'ea-guard-marketing-review/v2');
      assert.equal(verified.statement.decision, decision);
      assert.equal(verified.reviewerId, reviewerId);
      assert.match(verified.statementSha256, /^[a-f0-9]{64}$/);
      assert.match(verified.signatureSha256, /^[a-f0-9]{64}$/);
    }
    assert.deepEqual(nonFileRequests, []);
  } finally {
    await browser.close();
  }
});
