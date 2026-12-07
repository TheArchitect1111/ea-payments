/**
 * Unified Website Publish Gate — THE only path that may set ExperiencePage status=published.
 *
 * Pipeline (mandatory, every caller):
 *   Compose (Director → Layout Composer) → website_site → Experience Director → Approved? → persist
 *
 * Does not expand Experience Director scoring — reuses evaluateExperienceForDirector + assert gate.
 */
import type { Data } from '@measured/puck';
import {buildLivePrincipalWebsite,liveDigest,livePrincipalEnabled,type LiveScope} from '@/lib/ea-principal-live-policy';
import {FactorySolutionSnapshot,type FactorySolution} from '@/lib/factory-preview-delivery-artifact';
import {loadStudioRecordStrict,saveStudioRecordStrict,listStudioRecordsStrict} from '@/lib/creative-studio/persistence';
import { airtableConfigured } from '@/lib/data/airtable-client';
import {
  getExperiencePage,
  listExperiencePages,
  saveExperiencePage,
  verifyExperiencePageDurable,
} from '@/lib/experience-builder/page-store';
import { previewPathForPage, type ExperiencePage } from '@/lib/experience-builder/types';
import { evaluateExperienceForDirector } from '@/lib/factory-experience-director';
import {
  assertExperienceDirectorPublishGate,
  canPublishFromExperienceReview,
  type ExperienceReviewData,
} from '@/lib/factory-experience-review';
import { publicPortalLoginUrl } from '@/lib/ctp-portal-host';
import { composeDirectedWebsite, puckContainsFeatureCards } from '@/lib/layout-composer';
import {
  ensureOrganizationForPortal,
  findOrganizationByPortalSlug,
  updateOrganizationWorkspaceConfig,
} from '@/lib/organizations';
import {
  buildDefaultMemberHome,
  getPortalMemberHome,
  savePortalMemberHome,
} from '@/lib/portal-member-home';
import { EA_PLATFORM_URL } from '@/lib/platform-urls';
import { isFactoryPreviewStorageEnabled } from '@/lib/factory-synthetic-project-access.mjs';

type PreviewPublisherContext = {
  organizationId: string;
  actor: { email: string; role?: string };
};

export type WebsitePortalProvisionInput = {
  portalSlug: string;
  businessName: string;
  organizationName?: string;
  organizationId?: string;
  clientRecordId?: string;
  tagline?: string;
  headline?: string;
  ctaLabel?: string;
  primaryColor?: string;
  accentColor?: string;
  industry?: string;
  email?: string;
  aboutBody?: string;
  existingWebsiteUrl?: string;
  logoUrl?: string;
  themeId?: string;
  force?: boolean;
  portalLoginHref?: string;
  whoTheyAre?: string;
  mission?: string;
  story?: string;
  whyTheyExist?: string;
  whoTheyHelp?: string;
  whyItMatters?: string;
  whatChanges?: string;
  primaryAudience?: string;
  differentiators?: string[];
  brandVoice?: string;
  member?: {
    whereYouAre?: string;
    whatNext?: string;
    purpose?: string;
    whatSuccessLooksLike?: string;
  };
  principalRelease?:{scope:LiveScope;solution:FactorySolution;websiteDigest:string;pageId:string};
  previewProjectId?: string;
  previewContext?: PreviewPublisherContext;
};

export type WebsitePublishGateResult = {
  ok: boolean;
  pageId?: string;
  siteUrl?: string;
  previewPath?: string;
  error?: string;
  directorReview?: ExperienceReviewData;
  directorGate?: ReturnType<typeof assertExperienceDirectorPublishGate>;
  compositionSignature?: string;
  skippedExisting?: boolean;
};

function baseUrl(): string {
  if (isFactoryPreviewStorageEnabled()) {
    const deploymentHost = process.env.VERCEL_URL?.trim();
    return deploymentHost && /^[a-z0-9.-]+$/i.test(deploymentHost)
      ? `https://${deploymentHost}`
      : '';
  }
  return (process.env.NEXT_PUBLIC_BASE_URL || EA_PLATFORM_URL).replace(/\/$/, '');
}

export function sitePathForSlug(portalSlug: string): string {
  return `/sites/${portalSlug}`;
}

export function siteUrlForSlug(portalSlug: string): string {
  return `${baseUrl()}${sitePathForSlug(portalSlug)}`;
}

function buildDefaultAboutBody(input: {
  brand: string;
  industry?: string;
  existingWebsiteUrl?: string;
}): string {
  const base = input.industry
    ? `${input.brand} helps people in ${input.industry} move from interest to action with a clear offer and guided next steps.`
    : `${input.brand} helps people move from interest to action with a clear offer, proof, and a simple next step.`;
  if (input.existingWebsiteUrl) {
    return `${base}\n\nCurrent presence: ${input.existingWebsiteUrl}`;
  }
  return base;
}

async function resolveOrganizationId(
  input: WebsitePortalProvisionInput,
  slug: string,
): Promise<string | null> {
  const provided = input.organizationId?.trim();
  if (provided && !provided.startsWith('org_')) return provided;

  const existing = await findOrganizationByPortalSlug(slug);
  if (existing?.id && !existing.id.startsWith('org_')) return existing.id;

  const ensured = await ensureOrganizationForPortal({
    portalSlug: slug,
    name: input.businessName,
    organizationName: input.organizationName,
    clientRecordId: input.clientRecordId,
  });
  if (ensured.orgId && !ensured.orgId.startsWith('org_')) return ensured.orgId;
  return null;
}

async function syncOrganizationPortalSkin(
  organizationId: string,
  input: {
    primaryColor?: string;
    accentColor?: string;
    logoUrl?: string;
    workspaceName?: string;
    themeId?: string;
  },
): Promise<void> {
  if (!organizationId || organizationId.startsWith('org_')) return;
  const primary = input.primaryColor?.trim();
  const accent = input.accentColor?.trim();
  const logo = input.logoUrl?.trim();
  const workspaceName = input.workspaceName?.trim();
  const themeId = input.themeId?.trim();
  if (!primary && !accent && !logo && !workspaceName && !themeId) return;

  const brandColors =
    primary || accent
      ? JSON.stringify({
          ...(primary ? { primary } : {}),
          ...(accent ? { accent } : {}),
        })
      : undefined;

  await updateOrganizationWorkspaceConfig(organizationId, {
    ...(brandColors ? { brandColors } : {}),
    ...(logo ? { logo } : {}),
    ...(workspaceName ? { workspaceName } : {}),
    ...(themeId ? { themeId } : {}),
  });
}

async function ensureDefaultMemberHome(input: {
  portalSlug: string;
  organizationId: string;
  organizationName: string;
}): Promise<void> {
  try {
    const existing = await getPortalMemberHome(input.portalSlug, input.organizationId);
    if (existing) return;
    await savePortalMemberHome(
      buildDefaultMemberHome({
        portalSlug: input.portalSlug,
        organizationId: input.organizationId,
        organizationName: input.organizationName,
      }),
    );
  } catch (err) {
    console.error('[website-publish-gate] member home seed failed:', err);
  }
}

export async function findPublishedSitePage(portalSlug: string): Promise<ExperiencePage | null> {
  const slug = portalSlug.trim().toLowerCase();
  if (!slug) return null;

  if (isFactoryPreviewStorageEnabled()) {
    const { factoryPreviewStoreFromEnvironment } =
      await import('@/lib/factory-synthetic-project-store-loader.mjs');
    const store = await factoryPreviewStoreFromEnvironment();
    try {
      const page = await store.readPublishedWebsitePage(slug);
      if (!page) return null;
      return {
        id: page.pageId,
        organizationId: '',
        portalSlug: page.portalSlug,
        title: page.title,
        status: 'published',
        puckData: page.puckData as Data,
        updatedAt: page.updatedAt,
        publishedAt: page.publishedAt,
        previewPath: sitePathForSlug(page.portalSlug),
      };
    } finally {
      await store.close();
    }
  }

  const org = await findOrganizationByPortalSlug(slug);
  if (!org?.id || org.id.startsWith('org_')) return null;

  const pages = await listExperiencePages(org.id, slug);
  const published = pages.filter((page) => page.status === 'published');
  if (published.length === 0) return null;
  const home = published.find(
    (page) => page.title.toLowerCase() === 'home' || page.id.includes('-home-'),
  );
  return home || published[0];
}

function packFromProvisionInput(
  input: WebsitePortalProvisionInput,
  brand: string,
): Record<string, unknown> {
  return {
    industry: input.industry,
    opportunityBrief: {
      organization: brand,
      industry: input.industry,
      whoTheyAre: input.whoTheyAre || input.aboutBody,
      mission: input.mission || input.whyTheyExist,
      audience: input.primaryAudience || input.whoTheyHelp,
      whoTheyHelp: input.whoTheyHelp || input.primaryAudience,
      whyItMatters: input.whyItMatters,
      stakes: input.whyItMatters,
      whatChanges: input.whatChanges,
      outcomes: input.whatChanges,
      brand: {
        headline: input.headline || brand,
        voice: input.brandVoice || input.tagline,
        primary: input.primaryColor,
        accent: input.accentColor,
      },
      member: input.member || {
        whereYouAre: `Connected to ${brand} workspace.`,
        whatNext: 'Continue with the next guided step.',
        purpose: input.mission || input.whoTheyAre || brand,
        whatSuccessLooksLike: input.whatChanges || 'Clear progress and a trusted next step.',
      },
    },
  };
}

function attachDirectorMeta(
  puckData: Data,
  meta: {
    classification: unknown;
    creativeDirection: unknown;
    scenePlan: unknown;
    compositionSignature: string;
    directorReview: ExperienceReviewData;
    websiteSite?: Record<string, unknown>;
  },
): Data {
  const rootProps = {
    ...((puckData.root as { props?: Record<string, unknown> } | undefined)?.props || {}),
    storyClassification: meta.classification,
    creativeDirection: meta.creativeDirection,
    scenePlan: meta.scenePlan,
    compositionSignature: meta.compositionSignature,
    ...(meta.websiteSite ? { websiteSite: meta.websiteSite } : {}),
    experienceDirectorReview: {
      approvalStatus: meta.directorReview.approvalStatus,
      scores: meta.directorReview.scores,
      evaluatedAt: meta.directorReview.evaluatedAt,
      blueprintRef: meta.directorReview.blueprintRef,
    },
  };
  return {
    ...puckData,
    root: {
      ...(puckData.root || {}),
      props: rootProps,
    } as Data['root'],
  };
}

/**
 * Sole implementation that may publish a directed Website + Portal homepage.
 * Rejects when Experience Director is not Approved (overall ≥80 required by deriveApprovalStatus).
 */
/** Prepare exactly the reference-derived render that the independent tenant reviewer sees. */
export function preparePrincipalWebsitePublication(input:WebsitePortalProvisionInput){
 const release=input.principalRelease;
 if(!release)throw Error('Principal release required');
 const solution=FactorySolutionSnapshot.parse(release.solution),slug=input.portalSlug.trim().toLowerCase();
 if(release.scope.portalSlug!==slug||release.scope.organizationId!==input.organizationId||solution.website.brand!==input.businessName)throw Error('Principal website scope mismatch');
 const puckData=buildLivePrincipalWebsite(solution,slug);
 const websiteDigest=liveDigest(puckData);
 if(websiteDigest!==release.websiteDigest)throw Error('Reviewed website changed');
 const pack=packFromProvisionInput(input,solution.website.brand);
 const composed=composeDirectedWebsite({organization:{organizationName:solution.website.brand,industry:input.industry,whoTheyAre:input.aboutBody,mission:input.mission,brandHeadline:solution.website.headline,brandSubhead:solution.website.description,member:input.member},portalLoginHref:'/portal/login?next='+encodeURIComponent('/portal/'+slug),sitePath:sitePathForSlug(slug),primaryColor:solution.website.primaryColor,accentColor:solution.website.accentColor});
 // Score the actual section sequence, not a separate generic render.
 const site={...composed.websiteSite,pages:[{sections:puckData.content.filter(b=>b.type==='EAHero'||b.type==='EATextSection').map(b=>({role:b.type==='EAHero'?'hero':String(b.props.label||'story')}))}]};
 const directorReview=evaluateExperienceForDirector({projectId:release.scope.projectId,blueprintRef:websiteDigest,site,pack});
 const directorGate=assertExperienceDirectorPublishGate(directorReview);
 return {puckData,websiteDigest,directorReview,directorGate,site};
}

export async function findPrincipalPublishedSiteStrict(organizationId:string,slug:string){
 const rows=await listStudioRecordsStrict<ExperiencePage>('experience',organizationId);
 const pages=rows.filter(p=>p?.organizationId===organizationId&&p.portalSlug===slug&&p.status==='published'&&p.puckData);
 if(pages.length>1)throw Error('Multiple existing published pages require review');
 return pages[0]??null;
}
async function publishReviewedPrincipalWebsite(input:WebsitePortalProvisionInput):Promise<WebsitePublishGateResult>{
 const release=input.principalRelease!;
 if(!livePrincipalEnabled())return {ok:false,error:'Live Principal publication disabled'};
 const ready=preparePrincipalWebsitePublication(input);
 if(!ready.directorGate.ok)return {ok:false,error:ready.directorGate.error,directorGate:ready.directorGate,directorReview:ready.directorReview};
 const slug=release.scope.portalSlug,org=await findOrganizationByPortalSlug(slug,{fresh:true});
 if(!org||org.status!=='Active'||org.id!==release.scope.organizationId||org.clientRecordId!==release.scope.clientRecordId)return {ok:false,error:'Live organization mismatch'};
 // Read the durable approval again at the actual publication boundary.
 const {checkedLiveRecord,liveRecordId,livePageId}=await import('@/lib/ea-principal-live-policy');
 const raw=await loadStudioRecordStrict('media',liveRecordId(release.scope),release.scope.organizationId);
 const approved=checkedLiveRecord(raw,release.scope);
 if(approved.status!=='publishing'||approved.payload.websiteDigest!==ready.websiteDigest||livePageId(approved.payload)!==release.pageId||liveDigest(approved.payload.solution)!==liveDigest(release.solution))return {ok:false,error:'Durable release approval mismatch'};
 const existing=await findPrincipalPublishedSiteStrict(org.id,slug);
 if(existing&&existing.id!==release.pageId)return {ok:false,error:'Existing website preserved'};
 const page:ExperiencePage={id:release.pageId,organizationId:org.id,portalSlug:slug,title:'Home',status:'published',puckData:ready.puckData,updatedAt:new Date().toISOString(),publishedAt:existing?.publishedAt||new Date().toISOString(),previewPath:previewPathForPage(slug,release.pageId)};
 if(existing&&liveDigest(existing.puckData)!==ready.websiteDigest)return {ok:false,error:'Published content changed; review required'};
 if(!existing)await saveStudioRecordStrict({recordType:'experience',id:page.id,organizationId:org.id,title:page.title,payload:page,expected:null});
 const durable=await loadStudioRecordStrict<ExperiencePage>('experience',release.pageId,org.id);
 if(!durable||durable.organizationId!==org.id||durable.portalSlug!==slug||durable.status!=='published'||liveDigest(durable.puckData)!==ready.websiteDigest)return {ok:false,error:'Published page readback mismatch'};
 return {ok:true,pageId:release.pageId,siteUrl:siteUrlForSlug(slug),previewPath:page.previewPath,directorGate:ready.directorGate,directorReview:ready.directorReview,compositionSignature:ready.websiteDigest};
}

export async function publishWebsiteThroughDirectorGate(
  input: WebsitePortalProvisionInput,
): Promise<WebsitePublishGateResult> {
  const slug = input.portalSlug.trim().toLowerCase();
  if (!slug) {
    return { ok: false, error: 'Missing portal slug' };
  }

  try {
    if(input.principalRelease)return await publishReviewedPrincipalWebsite(input);
    const previewMode = isFactoryPreviewStorageEnabled();
    let organizationId = '';
    if (previewMode) {
      if (!input.previewProjectId || !input.previewContext) {
        return { ok: false, error: 'Authenticated Preview project context is required to publish this website.' };
      }
      const { factoryPreviewStoreFromEnvironment } =
        await import('@/lib/factory-synthetic-project-store-loader.mjs');
      const store = await factoryPreviewStoreFromEnvironment();
      try {
        const project = await store.getProject(input.previewProjectId, input.previewContext);
        if (!project || project.status !== 'ACTIVE') {
          return { ok: false, error: 'An active Preview Factory project in your tenant is required.' };
        }
        if (project.portalSlug !== slug) {
          return { ok: false, error: 'Preview website slug must match the persisted project tenant slug.' };
        }
      } finally {
        await store.close();
      }
    } else {
      const resolved = await resolveOrganizationId(input, slug);
      if (!resolved) {
        return {
          ok: false,
          error:
            'Website publish requires a durable organization. Check Airtable Organizations for this portal slug.',
        };
      }
      organizationId = resolved;
    }

    const businessName =
      input.organizationName?.trim() || input.businessName.trim() || 'Your Business';

    if (!previewMode) {
      await syncOrganizationPortalSkin(organizationId, {
        primaryColor: input.primaryColor,
        accentColor: input.accentColor,
        logoUrl: input.logoUrl,
        workspaceName: businessName,
        themeId: input.themeId,
      });
      await ensureDefaultMemberHome({
        portalSlug: slug,
        organizationId,
        organizationName: businessName,
      });
    }

    let existing: ExperiencePage | null;
    if (previewMode) {
      const { factoryPreviewStoreFromEnvironment } =
        await import('@/lib/factory-synthetic-project-store-loader.mjs');
      const store = await factoryPreviewStoreFromEnvironment();
      try {
        const page = await store.readPublishedWebsitePageForProject(
          input.previewProjectId!,
          input.previewContext!,
        );
        existing = page ? {
          id: page.pageId,
          organizationId: '',
          portalSlug: page.portalSlug,
          title: page.title,
          status: 'published',
          puckData: page.puckData as Data,
          updatedAt: page.updatedAt,
          publishedAt: page.publishedAt,
          previewPath: sitePathForSlug(page.portalSlug),
        } : null;
      } finally {
        await store.close();
      }
    } else {
      existing = await findPublishedSitePage(slug);
    }
    if (existing && !input.force) {
      return {
        ok: true,
        pageId: existing.id,
        siteUrl: siteUrlForSlug(slug),
        previewPath: existing.previewPath || previewPathForPage(slug, existing.id),
        skippedExisting: true,
      };
    }

    const previewDeliveryPath =
      `/factory-preview/delivery/${slug}/${input.previewProjectId}`;
    const portalLogin = previewMode
      ? `/factory-preview/sign-in?mode=client&next=${encodeURIComponent(previewDeliveryPath)}`
      : input.portalLoginHref || publicPortalLoginUrl(slug);
    const sitePath = sitePathForSlug(slug);
    const industry = input.industry?.trim();
    const existingWebsiteUrl = input.existingWebsiteUrl?.trim() || undefined;
    const aboutBody =
      input.aboutBody?.trim() ||
      buildDefaultAboutBody({ brand: businessName, industry, existingWebsiteUrl });

    const composed = composeDirectedWebsite({
      organization: {
        organizationName: businessName,
        industry,
        primaryAudience: input.primaryAudience || input.whoTheyHelp,
        whoTheyAre: input.whoTheyAre || aboutBody,
        mission: input.mission || input.whyTheyExist,
        story: input.story,
        whyTheyExist: input.whyTheyExist || input.mission,
        whoTheyHelp: input.whoTheyHelp || input.primaryAudience,
        whyItMatters: input.whyItMatters,
        whatChanges: input.whatChanges,
        differentiators: input.differentiators,
        brandHeadline: input.headline?.trim() || businessName,
        brandSubhead: input.tagline?.trim(),
        brandCta: input.ctaLabel?.trim(),
        brandVoice: input.brandVoice,
        primaryColor: input.primaryColor?.trim(),
        accentColor: input.accentColor?.trim(),
        portalLoginHref: portalLogin,
        sitePath,
        member: input.member,
      },
      portalLoginHref: portalLogin,
      sitePath,
      primaryColor: input.primaryColor?.trim(),
      accentColor: input.accentColor?.trim(),
    });

    if (puckContainsFeatureCards(composed.puckData)) {
      return {
        ok: false,
        error: 'Publish rejected — Layout Composer emitted EAFeatures (forbidden).',
      };
    }

    const pack = packFromProvisionInput(
      { ...input, aboutBody, portalSlug: slug },
      businessName,
    );
    const directorReview = evaluateExperienceForDirector({
      projectId: `publish:${slug}`,
      blueprintRef: `website_site:${slug}:${composed.composed.compositionSignature}`,
      site: composed.websiteSite,
      pack,
    });
    const directorGate = assertExperienceDirectorPublishGate(directorReview);
    if (!directorGate.ok || !canPublishFromExperienceReview(directorReview)) {
      return {
        ok: false,
        error:
          directorGate.error ||
          `Experience Director status is ${directorReview.approvalStatus} (overall ${directorReview.scores.overall}). Publish blocked.`,
        directorReview,
        directorGate,
        compositionSignature: composed.composed.compositionSignature,
      };
    }

    const puckData = attachDirectorMeta(composed.puckData, {
      classification: composed.director.classification,
      creativeDirection: composed.director.creativeDirection,
      scenePlan: composed.composed.scenes.map((item) => ({
        role: item.role,
        compositionId: item.compositionId,
        job: item.scene.job,
      })),
      compositionSignature: composed.composed.compositionSignature,
      directorReview,
      websiteSite: composed.websiteSite,
    });
    const themedPuckData: Data = {
      ...puckData,
      root: {
        ...(puckData.root || {}),
        props: {
          ...((puckData.root as { props?: Record<string, unknown> } | undefined)?.props || {}),
          themeId: input.themeId?.trim() || 'ea-default-theme',
        },
      } as Data['root'],
    };

    const now = new Date().toISOString();
    const id = existing?.id || `exp-home-${slug}-${Date.now().toString(36)}`;
    const page: ExperiencePage = {
      id,
      organizationId,
      portalSlug: slug,
      title: 'Home',
      status: 'published',
      puckData: themedPuckData,
      updatedAt: now,
      publishedAt: existing?.publishedAt || now,
      previewPath: previewPathForPage(slug, id),
    };

    let savedId = id;
    let savedPreviewPath = page.previewPath;
    if (previewMode) {
      const { factoryPreviewStoreFromEnvironment } =
        await import('@/lib/factory-synthetic-project-store-loader.mjs');
      const store = await factoryPreviewStoreFromEnvironment();
      try {
        const saved = await store.writePublishedWebsitePage(
          input.previewProjectId!,
          page.puckData,
          input.previewContext!,
        );
        if (!saved) {
          return { ok: false, error: 'Preview Factory project not found during website persistence.', directorReview, directorGate };
        }
        savedId = saved.pageId;
        savedPreviewPath = sitePathForSlug(slug);
      } finally {
        await store.close();
      }
    } else {
      await saveExperiencePage(page);
      const saved = await getExperiencePage(id);
      if (!saved) {
        return { ok: false, error: 'Failed to persist website page', directorReview, directorGate };
      }

      if (airtableConfigured()) {
        const durable = await verifyExperiencePageDurable(id);
        if (!durable) {
          return {
            ok: false,
            error:
              'Website page saved to memory but not confirmed in Airtable Creative Studio. Ensure the Creative Studio table exists and Record Type includes Experience.',
            directorReview,
            directorGate,
          };
        }
      }
    }

    return {
      ok: true,
      pageId: savedId,
      siteUrl: siteUrlForSlug(slug),
      previewPath: savedPreviewPath,
      directorReview,
      directorGate,
      compositionSignature: composed.composed.compositionSignature,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Website publish gate failed',
    };
  }
}

/**
 * Experience Builder republish — same ED gate; uses stored website_site meta when present.
 */
export async function publishExistingExperiencePageThroughDirectorGate(input: {
  pageId: string;
  organizationId: string;
  portalSlug: string;
}): Promise<WebsitePublishGateResult> {
  if (isFactoryPreviewStorageEnabled()) {
    return {
      ok: false,
      error: 'Experience Builder republish is unavailable in isolated Preview; publish from an active Preview Factory project.',
    };
  }
  const page = await getExperiencePage(input.pageId, input.organizationId);
  if (!page || page.portalSlug !== input.portalSlug) {
    return { ok: false, error: 'Portal access denied for this page.' };
  }

  const rootProps =
    (page.puckData.root as { props?: Record<string, unknown> } | undefined)?.props || {};
  const brand = String(rootProps.title || page.title || input.portalSlug);
  const websiteSite =
    rootProps.websiteSite && typeof rootProps.websiteSite === 'object'
      ? (rootProps.websiteSite as Record<string, unknown>)
      : null;

  // Prefer re-running directed compose from stored classification inputs when thin.
  if (!websiteSite) {
    return publishWebsiteThroughDirectorGate({
      portalSlug: input.portalSlug,
      businessName: brand,
      organizationName: brand,
      organizationId: input.organizationId,
      force: true,
      headline: typeof rootProps.primaryArchetype === 'string' ? brand : brand,
    });
  }

  const pack = {
    industry: String((websiteSite.organization as { industry?: string } | undefined)?.industry || ''),
    opportunityBrief: {
      organization: brand,
      industry: (websiteSite.organization as { industry?: string } | undefined)?.industry,
      whoTheyAre: (websiteSite.story as { whoTheyAre?: string } | undefined)?.whoTheyAre,
      mission: (websiteSite.story as { whyTheyExist?: string } | undefined)?.whyTheyExist,
      whoTheyHelp: (websiteSite.story as { whoTheyHelp?: string } | undefined)?.whoTheyHelp,
      whyItMatters: (websiteSite.story as { whyItMatters?: string } | undefined)?.whyItMatters,
      whatChanges: (websiteSite.story as { whatChanges?: string } | undefined)?.whatChanges,
      brand: websiteSite.brand,
      member: (websiteSite.portal as { memberHome?: Record<string, unknown> } | undefined)?.memberHome,
    },
  };

  const directorReview = evaluateExperienceForDirector({
    projectId: `publish-existing:${input.pageId}`,
    blueprintRef: String(rootProps.compositionSignature || input.pageId),
    site: websiteSite,
    pack,
  });
  const directorGate = assertExperienceDirectorPublishGate(directorReview);
  if (!directorGate.ok) {
    return {
      ok: false,
      error: directorGate.error,
      directorReview,
      directorGate,
    };
  }

  const now = new Date().toISOString();
  const updated = await saveExperiencePage({
    ...page,
    status: 'published',
    publishedAt: page.publishedAt || now,
    updatedAt: now,
    puckData: attachDirectorMeta(page.puckData, {
      classification: rootProps.storyClassification,
      creativeDirection: rootProps.creativeDirection,
      scenePlan: rootProps.scenePlan,
      compositionSignature: String(rootProps.compositionSignature || ''),
      directorReview,
    }),
  });

  return {
    ok: true,
    pageId: updated.id,
    siteUrl: siteUrlForSlug(input.portalSlug),
    previewPath: updated.previewPath,
    directorReview,
    directorGate,
  };
}
