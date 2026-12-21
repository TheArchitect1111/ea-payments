// Public inquiry policy only. Never grants access to checkout, generation or delivery.
export const BRICKS_INQUIRY_BRANCH = 'ea/bricks-inquiry-release-20261221';
export function bricksInquiryPreview(env: Record<string,string|undefined> = process.env) {
  return env.VERCEL_ENV === 'preview' && env.VERCEL_TARGET_ENV !== 'production' &&
    env.VERCEL_GIT_COMMIT_REF === BRICKS_INQUIRY_BRANCH;
}
export function inquiryOfferingAllowed(slug: unknown): slug is 'qr' | 'websites' {
  return slug === 'qr' || slug === 'websites';
}
export function inquiryCopy(slug: 'qr' | 'websites') {
  return slug === 'qr'
    ? { desc:'Make your chosen destination easy to reach with a scan.', includes:['Discuss your destination and branding','Confirm the right QR solution'], delivery:'Availability and delivery will be confirmed before any order.' }
    : { desc:'Give customers a clear place to discover, understand and contact your business.', includes:['Discuss your website goals and mobile experience','Confirm content, functionality and handover scope'], delivery:'Scope, timing and hosting terms will be confirmed before any order.' };
}

/** Server-side attribution for the dedicated inquiry path. Never grants a sale. */
export function resolveInquiryOffering(offering: unknown, marketing: boolean):
  {ok:true;offering?:'qr'|'websites'} | {ok:false} {
  if (offering === undefined) return {ok:true};
  if (!marketing || !inquiryOfferingAllowed(offering)) return {ok:false};
  return {ok:true,offering};
}
