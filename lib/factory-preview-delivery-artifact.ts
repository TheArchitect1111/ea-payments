import { z } from 'zod';
import { ContentInput } from '@/lib/bricks/content-input';
import { buildContentReport } from '@/lib/bricks/content-report.mjs';

const PublishedDocument = ContentInput.pick({ key: true, title: true }).extend({
  body: z.string().min(1).max(12000),
});
const Digest = z.string().regex(/^[0-9a-f]{64}$/);
export const FactoryDeliveryArtifact = z.object({
  version: z.literal(1),
  projectId: z.string(),
  title: z.string(),
  documents: z.array(PublishedDocument.extend({ visibility: z.literal('member') })),
  report: z.object({
    source: z.literal('documents'),
    tenant: z.string(),
    sourceCount: z.number().int().nonnegative(),
    sourceKeys: z.array(z.string()),
  }),
});

export const FactoryDeliveryAction = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('prepare'),
    title: z.string().trim().min(1).max(200),
    documents: z.array(PublishedDocument).min(1).max(10)
      .refine((documents) => new Set(documents.map(({ key }) => key)).size === documents.length),
  }).strict(),
  z.object({ action: z.literal('approve'), sha256: Digest }).strict(),
  z.object({ action: z.literal('publish'), sha256: Digest }).strict(),
]);

type Prepare = Extract<z.infer<typeof FactoryDeliveryAction>, { action: 'prepare' }>;

export function buildFactoryDeliveryArtifact(organizationId: string, projectId: string, prepare: Prepare) {
  const documents = prepare.documents
    .map(({ key, title, body }) => ({ key, title, body, visibility: 'member' }))
    .sort((left, right) => left.key < right.key ? -1 : Number(left.key !== right.key));
  return JSON.stringify({
    version: 1,
    projectId,
    title: prepare.title,
    documents,
    report: buildContentReport(organizationId, 'documents', documents),
  });
}
