import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { FactoryDeliveryArtifact } from '../factory-preview-delivery-artifact';
import { z } from 'zod';

function key(tenant: string) {
  const secret = process.env.EA_STOREFRONT_PACKAGE_KEY || process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw Error('Package encryption unavailable');
  return Buffer.from(hkdfSync('sha256', secret, tenant, 'ea/storefront/preview/package/v1', 32));
}
export function seal(tenant: string, id: string, artifact: string) {
  const nonce = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', key(tenant), nonce);
  cipher.setAAD(Buffer.from(JSON.stringify([tenant, id])));
  const data = Buffer.concat([
    nonce,
    cipher.update(gzipSync(artifact)),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString('base64');
  if (data.length > 47000) throw Error('Asset too large');
  return data;
}
export function unseal(tenant: string, id: string, data: string) {
  const bytes = Buffer.from(data, 'base64');
  const cipher = createDecipheriv('aes-256-gcm', key(tenant), bytes.subarray(0, 12));
  cipher.setAAD(Buffer.from(JSON.stringify([tenant, id])));
  cipher.setAuthTag(bytes.subarray(-16));
  const artifact = gunzipSync(Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()]), {
    maxOutputLength: 262144,
  }).toString();
  const parsed = FactoryDeliveryArtifact.parse(JSON.parse(artifact));
  if (parsed.projectId !== id || parsed.report.tenant !== tenant) throw Error('Package identity mismatch');
  return {
    artifact,
    sha256: createHash('sha256').update(artifact).digest('hex'),
    ...unpack(parsed.documents),
  };
}
export function unpack(documents: { key: string; body: string }[]) {
  const welcome = documents.find((d) => d.key === 'welcome')?.body;
  const parts = documents.filter((d) => /^file-[0-8]$/.test(d.key));
  if (!welcome || !parts.length || parts.some((d, i) => d.key !== 'file-' + i))
    throw Error('Invalid package');
  const files = z
    .array(
      z.object({ name: z.string().regex(/^[a-z-]+\.(html|svg|jpg|vcf|txt|pdf)$/), data: z.string().min(1) }),
    )
    .min(1)
    .parse(JSON.parse(parts.map((d) => d.body).join('')));
  return { welcome, files };
}
