import { PDFDocument } from 'pdf-lib';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { join } from 'node:path';
import sharp from 'sharp';
import { chromium } from 'playwright';
import { getStorefrontProducts } from '../lib/ea-storefront/catalog';
import { renderOrder } from '../lib/ea-storefront/render';
import { seal, unseal } from '../lib/ea-storefront/package';
Object.assign(process.env, {
  NODE_ENV: 'development',
  HOSTNAME: '127.0.0.1',
  EA_FACTORY_SYNTHETIC_MODE: '1',
  EA_STOREFRONT_PACKAGE_KEY: randomBytes(32).toString('hex'),
  EA_FACTORY_SYNTHETIC_SQLITE_PATH: join(
    process.cwd(),
    '.next',
    'ea-factory-synthetic-' + randomBytes(16).toString('hex'),
    'projects.sqlite',
  ),
});
delete process.env.VERCEL;
delete process.env.VERCEL_ENV;
const { dispatchStorefrontFactoryOrder } = await import('../lib/ea-storefront/factory-dispatch');
const tenant = 'recStorefrontAlpha',
  email = 'fixture@example.invalid';
const context = {
  organizationId: tenant,
  actor: { email, role: 'owner' },
  membership: {
    id: 'recStorefrontMember',
    organizationId: tenant,
    userEmail: email,
    role: 'owner',
    status: 'active',
  },
};
const image =
  'data:image/png;base64,' +
  (
    await sharp({ create: { width: 480, height: 600, channels: 3, background: '#cb542e' } })
      .png()
      .toBuffer()
  ).toString('base64');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const page = await browser.newPage();
let count = 0;
try {
  for (const p of getStorefrontProducts()) {
    if (process.argv.length > 2 && !process.argv.slice(2).includes(p.slug)) continue;
    const id = randomUUID(),
      project = 'proj-syn-' + id;
    const first =
      (
        {
          qr: 'https://example.invalid/cedar',
          resources: 'Weekly planner',
          'digital-card': 'Cedar\ncedar@example.invalid\n+1 202 555 0120',
          websites: 'Cedar Studio',
          portals: 'Cedar members',
          presentations: 'Cedar annual report',
        } as Record<string, string>
      )[p.slug] || 'Cedar';
    const inputs = p.inputs.map((label, i) => ({ label, value: [first, 'Cedar meeting', 'Join us'][i] }));
    const order = {
      id,
      offering: p.slug,
      inputs: [...inputs, { label: 'Authorized image', authorized: true, value: image }],
    };
    const output = await renderOrder(tenant, project, order);
    assert(!output.bundle.published && !output.bundle.fulfillmentComplete);
    const sealed = seal(tenant, project, output.bundle.artifact);
    assert(!sealed.includes('Cedar'));
    assert.throws(() => unseal('recStorefrontBeta', project, sealed));
    assert.throws(() => unseal(tenant, 'proj-syn-wrong', sealed));
    assert.throws(() => unseal(tenant, project, (sealed[0] === 'X' ? 'A' : 'X') + sealed.slice(1)));
    const recovered = unseal(tenant, project, sealed);
    assert.equal(recovered.sha256, output.bundle.sha256);
    assert.deepEqual(recovered.files, output.files);
    assert(recovered.welcome.includes(id));
    if (p.slug !== 'qr') {
      const dispatch = () => dispatchStorefrontFactoryOrder(context as any, 'synthetic-alpha', order);
      const initial = await dispatch();
      assert.equal(initial.projectId, project);
      assert(!initial.replayed);
      assert((await dispatch()).replayed);
      await assert.rejects(() => dispatchStorefrontFactoryOrder(context as any, 'synthetic-beta', order));
    }
    for (const file of recovered.files) {
      if (file.name.endsWith('.html')) {
        for (const width of [390, 1280]) {
          await page.setViewportSize({ width, height: 800 });
          await page.setContent(file.data);
          assert(
            await page.evaluate(
              () =>
                document.documentElement.scrollWidth <= innerWidth &&
                Array.from(document.images).every((i) => i.naturalWidth > 0),
            ),
          );
          assert((await page.innerText('main')).includes('Cedar') || p.slug === 'resources');
          if (p.slug === 'websites') {
            await page.locator('nav a').last().click();
            assert.equal(await page.evaluate(() => location.hash), '#contact');
          }
          if (p.slug === 'portals') {
            await page.check('input');
            await page.click('summary');
            assert(await page.isVisible('details p'));
          }
        }
      } else if (/svg$|jpg$/.test(file.name)) {
        const source = Buffer.from(file.data, file.name.endsWith('jpg') ? 'base64' : 'utf8');
        const meta = await sharp(source).resize(200).png().toBuffer({ resolveWithObject: true });
        assert(meta.info.height > 0);
      } else if (file.name.endsWith('.pdf')) {
        const doc = await PDFDocument.load(Buffer.from(file.data, 'base64'));
        assert(doc.getPageCount() > 0);
      } else if (file.name.endsWith('.vcf'))
        assert(file.data.includes('EMAIL;TYPE=INTERNET:cedar@example.invalid'));
    }
    console.log(
      p.slug,
      recovered.files.map((f) => f.name).join(','),
      createHash('sha256').update(JSON.stringify(recovered.files)).digest('hex'),
    );
    count++;
  }
  if (process.argv.length === 2) assert.equal(count, 22);
  console.log('Verified render and package count', count);
} finally {
  await browser.close();
}
