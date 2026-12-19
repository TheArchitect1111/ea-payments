import { getStorefrontProducts, getStorefrontLaunchStatus } from '@/lib/ea-storefront/catalog';
import { samples } from '@/lib/ea-storefront/synthetic';
import { renderOrder } from '@/lib/ea-storefront/render';
import { proofCopies } from '@/lib/ea-storefront/proof';
import { seal, unseal } from '@/lib/ea-storefront/package';
import { prepareStorefrontStudioPlan } from '@/lib/ea-storefront/studio-plan';
import { createHash } from 'node:crypto';
import { legalDatabase } from '@/lib/trust-engine/native-agreement-store';
import { isFactoryPreviewStorageEnabled } from '@/lib/factory-synthetic-project-access.mjs';
import { cardFeatureEnabled } from '@/src/bricks/ea-connect-digital-cards/runtime.mjs';
import sharp from 'sharp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Fixed inputs only. Never accepts an order, identity, action, or upload.
// This check cannot write to the order store or perform an approval.
async function verify() {
  const results = [];
  const image =
    'data:image/png;base64,' +
    (
      await sharp({ create: { width: 480, height: 600, channels: 3, background: '#326456' } })
        .png()
        .toBuffer()
    ).toString('base64');
  const tenant = 'org_preview_cedar-fixture';
  for (const [index, p] of getStorefrontProducts().entries()) {
    const slug = p.slug;
    try {
      const id = '00000000-0000-4000-8000-' + String(index + 1).padStart(12, '0');
      const project = 'proj-syn-' + id;
      const inputs: unknown[] = p.inputs.map((label, i) => ({ label, value: samples[slug][i] }));
      if (
        [
          'headshots',
          'memory-book',
          'brand-identity',
          'celebration-kit',
          'invitations',
          'presentations',
          'media-kit',
          'qr',
        ].includes(slug)
      )
        inputs.push({
          label: 'Authorized image',
          value: image,
          authorized: true,
          kind: ['invitations', 'celebration-kit', 'presentations'].includes(slug) ? 'logo' : 'photo',
          eventUrl: 'https://example.invalid/cedar',
        });
      const { files, bundle } = await renderOrder(tenant, project, { id, offering: slug, inputs });
      const names = files.map((f) => f.name);
      const studio = prepareStorefrontStudioPlan(slug, inputs, names);
      const proof = await proofCopies(files);
      const digest = createHash('sha256').update(JSON.stringify(files)).digest('hex');
      let recovery = false;
      try {
        const sealed = seal(tenant, project, bundle.artifact);
        const opened = unseal(tenant, project, sealed);
        recovery = opened.sha256 === bundle.sha256 && JSON.stringify(opened.files) === JSON.stringify(files);
        try {
          unseal(tenant + '-other', project, sealed);
          recovery = false;
        } catch {
          /* required rejection */
        }
      } catch {
        /* fail closed */
      }
      results.push({
        slug,
        names,
        digest,
        recovery,
        proof: proof.length > 0 && proof.every((f) => files.every((source) => source.data !== f.data)),
        studio: studio?.status ?? null,
      });
    } catch {
      results.push({ slug, error: 'render-failed' });
    }
  }
  return results;
}
let cached: ReturnType<typeof verify> | undefined;
export async function GET() {
  if (
    process.env.VERCEL !== '1' ||
    process.env.VERCEL_ENV !== 'preview' ||
    process.env.VERCEL_GIT_COMMIT_REF !== 'ea/dual-launch-integration-20261215' ||
    !process.env.VERCEL_GIT_COMMIT_SHA
  )
    return new Response(null, { status: 404 });
  let orderStore = false;
  try {
    const db = await legalDatabase();
    const { rows } = await db.query(
      "select has_table_privilege(current_user,'ea_storefront.work_orders','SELECT') and has_table_privilege(current_user,'ea_storefront.work_orders','INSERT') as available",
    );
    orderStore = rows[0]?.available === true;
  } catch {
    /* report only the readiness flag */
  }
  const results = await (cached ??= verify());
  return Response.json(
    {
      scope: 'synthetic rendering only',
      commit: process.env.VERCEL_GIT_COMMIT_SHA,
      deployment: process.env.VERCEL_DEPLOYMENT_ID,
      orderStore,
      factory: isFactoryPreviewStorageEnabled(),
      privateCards: cardFeatureEnabled('ea-factory-preview-alpha'),
      commercial: getStorefrontLaunchStatus(),
      results,
    },
    { headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' } },
  );
}
