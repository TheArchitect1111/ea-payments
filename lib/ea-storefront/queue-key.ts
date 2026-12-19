import 'server-only';
import { hkdfSync } from 'node:crypto';

// Only derive this after the client has been authorized to read the published delivery.
export function queueKey(tenant: string, viewer: string, project: string, digest: string) {
  const secret = process.env.EA_STOREFRONT_PACKAGE_KEY || process.env.SESSION_SECRET;
  if (!secret || secret.length < 32 || !tenant || !viewer || !project || !digest) return undefined;
  const context = JSON.stringify(['ea/storefront/private-queue/v1', tenant, viewer, project, digest]);
  return Buffer.from(hkdfSync('sha256', secret, 'ea/private-workspace', context, 32)).toString('base64');
}
