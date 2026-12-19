const assert = require('node:assert/strict'),
  { chromium } = require('playwright'),
  { buildSync } = require('esbuild');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const p = await browser.newPage({ viewport: { width: 390, height: 820 } });
    p.setDefaultTimeout(4000);
    const code = buildSync({
      stdin: {
        contents:
          "import {createRoot} from 'react-dom/client';import Workspace from './app/ea-storefront/product/Workspace';createRoot(document.getElementById('root')).render(<Workspace files={window.files} slug='cedar' deliveryKey={window.keyName} queueSecret={window.secret}/>)",
        loader: 'tsx',
        resolveDir: process.cwd(),
      },
      bundle: true,
      jsx: 'automatic',
      write: false,
      define: { 'process.env.NODE_ENV': '"production"' },
    }).outputFiles[0].text;
    let secret = require('crypto').randomBytes(32).toString('base64');
    let files = [],
      keyName = '';
    await p.route('https://test.invalid/**', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body:
          '<div id="root"></div><script>window.secret=' +
          JSON.stringify(secret) +
          ';window.files=' +
          JSON.stringify(files) +
          ';window.keyName=' +
          JSON.stringify(keyName) +
          '</script>',
      }),
    );
    async function run(name, data, key = 'alpha') {
      files = Array.isArray(name) ? name : [{ name, data }];
      keyName = key;
      await p.goto('https://test.invalid/');
      await p.addScriptTag({ content: code });
    }
    await run('member-tasks.txt', 'Confirm seat;Review class');
    await p.getByLabel('Confirm seat').check();
    await run('member-tasks.txt', 'Confirm seat;Review class');
    await p.getByText('My tasks · 1 of 2 complete').waitFor();
    await run('member-tasks.txt', 'Confirm seat;Review class', 'beta');
    await p.getByText('My tasks · 0 of 2 complete').waitFor();
    console.log('PASS private task progress on reload and isolation by delivery key');
    await run('process-steps.txt', 'Check form;Assign owner');
    await p.fill('textarea', 'A1\nA1\n=99+1');
    await p.getByText('Route cases').click();
    await p.getByText('2 added. 1 duplicates skipped.').waitFor();
    await p.getByText('Complete step').first().click();
    const event = p.waitForEvent('download');
    await p.getByText('Export review queue').click();
    const download = await event;
    const text = require('fs').readFileSync(await download.path(), 'utf8');
    assert(text.includes('Assign owner') && text.includes("'=99+1"));
    console.log('PASS batch deduplication, routing, CSV export and formula neutralization');

    await p.getByText(/Saved encrypted/).waitFor();
    const storage = await p.evaluate(() => localStorage.getItem('ea-case-v1-alpha'));
    assert(storage && !storage.includes('=99+1') && !storage.includes(secret));
    await run('process-steps.txt', 'Check form;Assign owner');
    await p.getByText(/Assign owner/).waitFor();
    await run('process-steps.txt', 'Check form;Assign owner', 'beta');
    await p.getByText('Case routing').waitFor();
    assert.equal(await p.getByText('A1').count(), 0);
    const original = secret;
    secret = require('crypto').randomBytes(32).toString('base64');
    await run('process-steps.txt', 'Check form;Assign owner');
    await p.getByText(/Unable to verify/).waitFor();
    assert.equal(await p.evaluate(() => localStorage.getItem('ea-case-v1-alpha')), storage);
    secret = original;
    await p.evaluate(() => localStorage.setItem('ea-case-v1-alpha', 'damaged'));
    await run('process-steps.txt', 'Check form;Assign owner');
    await p.getByText(/Unable to verify/).waitFor();
    assert.equal(await p.evaluate(() => localStorage.getItem('ea-case-v1-alpha')), 'damaged');
    p.once('dialog', (d) => d.accept());
    await p.getByText('Clear saved batch').click();
    await p.getByText('Case routing').waitFor();
    assert.equal(await p.evaluate(() => localStorage.getItem('ea-case-v1-alpha')), null);
    console.log(
      'PASS encrypted queue reload, foreign delivery isolation, wrong key, damage preservation and clear',
    );
    await run([
      { name: 'campaign-plan.txt', data: '{}' },
      {
        name: 'campaign-copy.txt',
        data: Array.from({ length: 5 }, (_, i) => 'Confidential copy ' + i).join('\n\n---\n\n'),
      },
    ]);
    await p.getByText('Review post 1').click();
    await p.getByText('Confidential copy 0').waitFor();
    await p.fill('input[type=date]', '2028-02-27');
    const cal = p.waitForEvent('download');
    await p.getByText('Download five reminders').click();
    const ics = require('fs').readFileSync(await (await cal).path(), 'utf8');
    assert.equal(ics.match(/BEGIN:VEVENT/g).length, 5);
    assert(ics.includes('20280229') && ics.includes('20280302') && !ics.includes('Confidential'));
    console.log('PASS campaign review and private calendar export including leap day');
  } finally {
    await browser.close();
  }
})();
