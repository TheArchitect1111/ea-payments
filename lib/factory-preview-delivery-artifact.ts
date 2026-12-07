import { z } from 'zod';
import { ContentInput } from '@/lib/bricks/content-input';
import { buildContentReport } from '@/lib/bricks/content-report.mjs';

const PublishedDocument = ContentInput.pick({ key: true, title: true }).extend({
  body: z.string().min(1).max(12000),
});
const Digest = z.string().regex(/^[0-9a-f]{64}$/);
const SafeCopy=(max:number)=>z.string().trim().min(1).max(max).refine(v=>!/[<>\u0000-\u001f]/.test(v));
const Color=z.string().regex(/^#[0-9a-fA-F]{6}$/);
const Density=z.enum(['compact','comfortable','spacious']);
const Tone=z.enum(['light','dark']);
const ModuleId=z.string().regex(/^[a-z][a-z0-9-]{0,39}$/);
const Section=z.object({kind:z.enum(['about','services','process','proof','pricing','resources','contact']),title:SafeCopy(80),body:SafeCopy(240)}).strict();
export const FactorySolutionSnapshot=z.object({
  assemblyDigest:Digest,
  website:z.object({brand:SafeCopy(150),headline:SafeCopy(150),description:SafeCopy(500),primaryColor:Color,accentColor:Color,presentation:z.object({layout:z.enum(['split','centered','immersive']),tone:Tone,density:Density,ctaLabel:SafeCopy(40),sections:z.array(Section).max(6).refine(rows=>new Set(rows.map(r=>r.kind)).size===rows.length)}).strict()}).strict(),
  portal:z.object({headline:SafeCopy(150),description:SafeCopy(500),modules:z.array(z.object({id:ModuleId,name:SafeCopy(80)}).strict()).min(3).max(23).refine(rows=>new Set(rows.map(r=>r.id)).size===rows.length&&['dashboard','amplifi','update-hub'].every(id=>rows.some(r=>r.id===id)))}).strict(),
}).strict();
export type FactorySolution= z.infer<typeof FactorySolutionSnapshot>;

/** Project-scoped, immutable customer-facing design. Never include native evidence,
 * staff records, links from model output, secrets, or live entitlements. */
export function buildFactorySolutionSnapshot(assembly:any,organizationId:string,projectId:string):FactorySolution{
 if(!assembly||assembly.organizationId!==organizationId||assembly.projectId!==projectId||assembly.releaseAuthorized!==false)throw Error('Scoped assembly required');
 const content=assembly.website?.puckData?.content;
 const root=assembly.website?.puckData?.root?.props;
 if(!Array.isArray(content)||!root)throw Error('Website draft required');
 const hero=content.find((b:any)=>b.type==='EAHero')?.props;
 const presentation=assembly.website.presentation;
 const modules=assembly.portal?.bricks;
 if(!hero||!presentation||!Array.isArray(modules)||!Array.isArray(assembly.plan?.bricks)||modules.length!==assembly.plan.bricks.length||!modules.every((b:any)=>assembly.plan.bricks.includes(b.id)))throw Error('Incomplete website or portal snapshot');
 return FactorySolutionSnapshot.parse({assemblyDigest:assembly.requestDigest,
 website:{brand:root.title,headline:hero.title,description:hero.subtitle,primaryColor:root.primaryColor,accentColor:root.accentColor,presentation:{...presentation,sections:presentation.sections.map((s:any)=>({kind:s.kind,title:s.title,body:s.kind==='proof'?'Testimonials and outcome claims require independent verification.':s.kind==='pricing'?'Pricing content requires business approval.':s.body}))}},
 portal:{headline:assembly.portal.headline,description:assembly.portal.description,modules:modules.map((b:any)=>({id:b.id,name:b.name}))}});
}

export const FactoryDeliveryArtifact = z.object({
  version: z.literal(1),
  projectId: z.string(),
  title: z.string(),
  documents: z.array(PublishedDocument.extend({ visibility: z.literal('member') })),
  solution: FactorySolutionSnapshot.optional(),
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

export function buildFactoryDeliveryArtifact(organizationId: string, projectId: string, prepare: Prepare, solution?: FactorySolution) {
  const documents = prepare.documents
    .map(({ key, title, body }) => ({ key, title, body, visibility: 'member' }))
    .sort((left, right) => left.key < right.key ? -1 : Number(left.key !== right.key));
  return JSON.stringify({
    version: 1,
    projectId,
    title: prepare.title,
    documents,
    ...(solution ? {solution:FactorySolutionSnapshot.parse(solution)} : {}),
    report: buildContentReport(organizationId, 'documents', documents),
  });
}
