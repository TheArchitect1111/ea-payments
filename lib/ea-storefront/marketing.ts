import { bricksInquiryPreview } from './inquiry-scope';
// Marketing only. This must never authorize a payment, private draft or work order.
export function marketingPreview() {
  return bricksInquiryPreview() || (process.env.VERCEL_ENV === 'preview' &&
    process.env.VERCEL_TARGET_ENV !== 'production' &&
    [
      'ea/final-storefront-launch-20261219',
      'ea/stack-integration-repair-20261219',
      'ea/guard-marketing-qr-fix-20261219'
    ].includes(process.env.VERCEL_GIT_COMMIT_REF ?? ''));
}

export async function marketingEnabled() {
  if (marketingPreview()) return true;
  if (process.env.VERCEL_ENV !== 'production' ||
      process.env.EA_PUBLIC_STOREFRONT_ENABLED !== 'true' ||
      process.env.EA_PUBLIC_BRICKS_INQUIRY_ENABLED !== 'true') return false;
  const { headers } = await import('next/headers');
  return (await headers()).get('host')?.toLowerCase() === 'efficiencyarchitects.online';
}
