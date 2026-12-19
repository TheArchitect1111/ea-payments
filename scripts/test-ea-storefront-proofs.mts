import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { getStorefrontProducts } from '../lib/ea-storefront/catalog';
import { renderOrder } from '../lib/ea-storefront/render';
import { proofCopies } from '../lib/ea-storefront/proof';
import { prepareStorefrontStudioPlan } from '../lib/ea-storefront/studio-plan';
const artwork =
  'data:image/png;base64,' +
  (
    await sharp({ create: { width: 480, height: 600, channels: 3, background: '#123456' } })
      .png()
      .toBuffer()
  ).toString('base64');
for (const p of getStorefrontProducts().filter((p) => p.slug !== 'qr')) {
  const id = randomUUID(),
    inputs = [
      ...p.inputs.map((label, i) => ({
        label,
        value: i ? 'Private sample' : p.slug === 'resources' ? 'Weekly planner' : 'Cedar',
      })),
      {
        label: 'Authorized image',
        authorized: true,
        kind: 'logo',
        eventUrl: 'https://example.invalid/cedar',
        value: artwork,
      },
    ];
  const { files } = await renderOrder('recAlpha', 'proj-syn-' + id, { id, offering: p.slug, inputs });
  const copies = await proofCopies(files);
  assert(copies.length > 0);
  for (const copy of copies) {
    assert(!files.some((f) => f.data === copy.data));
    assert(
      copy.name.endsWith('.jpg') || (copy.name.endsWith('.html') && copy.data.includes('Pending approval')),
    );
  }
  const studio = prepareStorefrontStudioPlan(
    p.slug,
    inputs,
    files.map((f) => f.name),
  );
  if (studio?.status === 'REVIEW_REQUIRED')
    assert.equal(prepareStorefrontStudioPlan(p.slug, inputs, [])?.status, 'BLOCKED');
  console.log(p.slug, copies.length, 'proofs', studio?.status || 'non-Studio');
}
