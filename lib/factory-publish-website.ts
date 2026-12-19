import { digest, inspectPremium } from './factory-premium.mjs';
/**
 * Factory / OIB → live /sites/{slug} publish bridge.
 * Uses the unified publishWebsiteThroughDirectorGate only — no separate ED bypass.
 */
import { buildFactoryConceptPack, buildFactoryConceptPackAsync } from '@/lib/factory-concept-pack';
import type { ExperienceDirectorApprovalStatus } from '@/lib/factory-experience-review';
import { getFactoryProject, type FactoryProject } from '@/lib/factory-project-store';
import { isFactoryPreviewStorageEnabled } from '@/lib/factory-synthetic-project-access.mjs';
import { ensureOrganizationForPortal } from '@/lib/organizations';
import {
  buildMemberHomeFromOpportunityBrief,
  savePortalMemberHome,
} from '@/lib/portal-member-home';
import {
  provisionWebsitePortalSite,
  type WebsitePortalProvisionResult,
} from '@/lib/provision-website-portal';

const HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export type PreviewWebsitePublisherContext = {
  organizationId: string;
  actor: { email: string; role: string };
};

type PreviewProjectRecord = {
  projectId: string;
  organizationId: string;
  portalSlug: string;
  status: 'ACTIVE' | 'PAUSED';
  state: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function factoryProjectFromPreviewRecord(stored: PreviewProjectRecord): FactoryProject {
  const state = record(stored.state);
  if (state.synthetic !== true) throw new Error('Preview project is not marked synthetic.');
  const rawContext = record(state.context);
  const seed = { ...record(rawContext.seed), ...record(state.seed) };
  const client =
    text(state.client) ||
    text(seed.client) ||
    text(state.organizationName) ||
    stored.portalSlug;
  const goal = text(state.goal) || text(seed.goal) || 'Create a clear, welcoming online experience.';
  const deliverable =
    text(state.deliverable) || text(seed.deliverable) || 'A guided public website.';
  const industry = text(state.industry) || text(seed.industry);
  const notes = text(state.notes) || text(seed.notes);
  const pipelineStatus = text(state.pipelineStatus) || 'COMPLETE';
  const validStatuses = new Set([
    'CREATED', 'QUEUED', 'GENERATING', 'INTAKE', 'INTAKE_COMPLETE', 'RESEARCHING',
    'DISCOVERING', 'PLANNING', 'BUILDING', 'QA', 'PUBLISHING', 'UNDER_REVIEW',
    'PUBLISHED', 'COMPLETE', 'FAILED', 'CANCELLED',
  ]);
  const normalizedPipelineStatus = validStatuses.has(pipelineStatus)
    ? pipelineStatus as FactoryProject['pipelineStatus']
    : 'COMPLETE';
  const createdAt = stored.createdAt;
  const updatedAt = stored.updatedAt;
  const context = {
    schemaVersion: Number.isInteger(rawContext.schemaVersion) ? Number(rawContext.schemaVersion) : 1,
    projectId: stored.projectId,
    seed: {
      client,
      goal,
      deliverable,
      industry,
      notes,
      attachments: [],
      source: 'admin' as const,
    },
    pipelineStatus: normalizedPipelineStatus,
    outputs: Array.isArray(rawContext.outputs) ? rawContext.outputs : [],
    artifacts: Array.isArray(rawContext.artifacts) ? rawContext.artifacts : [],
    createdAt,
    updatedAt,
  };
  return {
    version: 1,
    id: stored.projectId,
    client,
    goal,
    deliverable,
    industry,
    notes,
    attachments: [],
    source: 'admin',
    pipelineStatus: normalizedPipelineStatus,
    context,
    createdAt,
    updatedAt,
    activity: [],
  };
}

async function loadPreviewProject(
  projectId: string,
  context: PreviewWebsitePublisherContext,
): Promise<{
  project: FactoryProject;
  context: PreviewWebsitePublisherContext;
  portalSlug: string;
} | { error: string }> {
  if (!['admin', 'owner'].includes(context.actor.role)) {
    return { error: 'Preview admin authorization is required to publish a website.' };
  }
  const { factoryPreviewStoreFromEnvironment } =
    await import('@/lib/factory-synthetic-project-store-loader.mjs');
  const store = await factoryPreviewStoreFromEnvironment();
  let stored: PreviewProjectRecord | null;
  try {
    stored = await store.getProject(projectId, context) as PreviewProjectRecord | null;
  } finally {
    await store.close();
  }
  if (!stored) return { error: 'Preview Factory project not found in your tenant.' };
  if (stored.organizationId !== context.organizationId) {
    return { error: 'Preview Factory project tenant does not match the authenticated publisher.' };
  }
  if (stored.status !== 'ACTIVE') return { error: 'Paused Preview projects cannot publish a website.' };

  if(stored.state.storefrontOrderId)return {error:'Use the independently reviewed storefront package for this project.'};
  const launchId = text(stored.state.eacpLaunchId);
  if (!launchId) return { error: 'Preview project must be linked to an approved EACP launch.' };
  const { getEACPLaunch } = await import('@/lib/eacp-launch');
  const launch = await getEACPLaunch(launchId, {
    organizationId: context.organizationId,
    actor: { email: context.actor.email },
  });
  if (!launch || launch.client !== text(stored.state.client)) {
    return { error: 'Linked EACP launch was not found in this tenant.' };
  }
  if (launch.status !== 'approved') {
    return { error: 'EACP approval is required before website publishing.' };
  }
  return {
    project: factoryProjectFromPreviewRecord(stored),
    context,
    portalSlug: stored.portalSlug,
  };
}

export type WebsitePublishGateInput = {
  businessName: string;
  headline: string;
  primaryColor: string;
  accentColor: string;
};

export type WebsitePublishGateResult = {
  ok: boolean;
  missing: string[];
};

/** Brand completeness check only — not the Experience Director publish gate. */
export function assertWebsitePublishGate(input: WebsitePublishGateInput): WebsitePublishGateResult {
  const missing: string[] = [];
  if (!input.businessName.trim()) missing.push('business name');
  if (!input.headline.trim()) missing.push('headline');
  if (!HEX.test(input.primaryColor.trim())) missing.push('primary color');
  if (!HEX.test(input.accentColor.trim())) missing.push('accent color');
  return { ok: missing.length === 0, missing };
}

export function portalSlugFromFactoryProject(project: FactoryProject, override?: string): string {
  const raw = (override || project.client || project.id).trim().toLowerCase();
  const base = raw
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 28);
  const suffix = project.id.replace(/[^a-z0-9]/gi, '').slice(-6).toLowerCase() || 'site';
  return `${base || 'client'}-${suffix}`;
}

export type PublishFactoryWebsiteResult = WebsitePortalProvisionResult & {
  portalSlug?: string;
  gate?: WebsitePublishGateResult;
  directorGate?: {
    ok: boolean;
    approvalStatus?: ExperienceDirectorApprovalStatus | 'Missing';
    error?: string;
  };
};

/**
 * Load OIB/concept brand from a Factory project and publish via the unified Director gate.
 * When a Factory concept has been selected, prefer that concept's directed story input.
 */
export async function publishFactoryWebsite(input: {
  projectId: string;
  portalSlug?: string;
  themeId?: string;
  force?: boolean;
  previewContext?: PreviewWebsitePublisherContext;
}): Promise<PublishFactoryWebsiteResult> {
  const previewMode = isFactoryPreviewStorageEnabled();
  let preview: Awaited<ReturnType<typeof loadPreviewProject>> | undefined;
  if (previewMode) {
    if (!input.previewContext) {
      return { ok: false, error: 'Authenticated Preview publisher context is required.' };
    }
    try {
      preview = await loadPreviewProject(input.projectId, input.previewContext);
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Preview publisher authentication failed.',
      };
    }
  }
  const project = previewMode
    ? preview && 'project' in preview ? preview.project : null
    : await getFactoryProject(input.projectId);
  if (!project) {
    return {
      ok: false,
      error: previewMode && preview && 'error' in preview
        ? preview.error
        : 'Factory project not found.',
    };
  }
  if (previewMode && input.portalSlug &&
      input.portalSlug.trim().toLowerCase() !== (preview as { portalSlug: string }).portalSlug) {
    return { ok: false, error: 'Preview website slug must match the persisted project tenant slug.' };
  }

  const { projectContextFromProject } = await import('@/lib/factory-project-context');
  const {
    getConceptPreviewDraft,
    listConceptPreviewsFromContext,
    readCreativeDirection,
    readExperienceConceptsArtifact,
  } = await import('@/lib/factory-concept-previews');
  const { conceptToOrganizationStoryInput } = await import('@/lib/factory-concept-to-director');

  const context = projectContextFromProject(project);
  const conceptsArt = readExperienceConceptsArtifact(context);
  const conceptData = (conceptsArt?.data || {}) as {
    selectedConceptId?: string | null;
    selectionStatus?: string;
    concepts?: Array<{ id: string; name: string; rationale?: string; story?: unknown }>;
  };
  const selectedId = conceptData.selectedConceptId?.trim();
  const selectionReady =
    Boolean(selectedId) &&
    Boolean(conceptData.selectionStatus) &&
    conceptData.selectionStatus !== 'awaiting_review';

  const pack = previewMode
    ? buildFactoryConceptPack(project)
    : await buildFactoryConceptPackAsync(project);
  const brand = pack.opportunityBrief?.brand;
  let businessName =
    pack.opportunityBrief?.organization?.trim() ||
    pack.clientName?.trim() ||
    project.client.trim() ||
    'Client';
  let headline = brand?.headline?.trim() || pack.landing?.headline?.trim() || businessName;
  let subhead = brand?.subhead?.trim() || pack.landing?.subhead?.trim() || undefined;
  let primaryColor = brand?.primary?.trim() || '#1B2B4D';
  let accentColor = brand?.accent?.trim() || '#C9A844';
  let ctaLabel = brand?.cta?.trim() || pack.landing?.cta?.trim() || 'Get started';
  let themeId = input.themeId;
  let directedStory: ReturnType<typeof conceptToOrganizationStoryInput> | null = null;

  if (selectionReady && selectedId) {
    const creative = readCreativeDirection(context);
    const concept =
      (conceptData.concepts || []).find((c) => c.id === selectedId) ||
      ({ id: selectedId, name: selectedId } as { id: string; name: string });
    const draft =
      getConceptPreviewDraft(context, selectedId) ||
      listConceptPreviewsFromContext(context)?.previews.find((p) => p.conceptId === selectedId);
    const slugHint =
      (previewMode ? (preview as { portalSlug: string }).portalSlug : input.portalSlug) ||
      (project.client.toLowerCase().includes('amanda') ? 'amanda-catherine' : undefined);
    directedStory = conceptToOrganizationStoryInput({
      concept: concept as never,
      creativeDirection: creative,
      portalSlug: slugHint,
    });
    businessName = directedStory.organizationName || businessName;
    headline = directedStory.brandHeadline || headline;
    subhead = directedStory.brandSubhead || subhead;
    primaryColor = directedStory.primaryColor || draft?.primaryColor || primaryColor;
    accentColor = directedStory.accentColor || draft?.accentColor || accentColor;
    ctaLabel = directedStory.brandCta || ctaLabel;
    themeId = themeId || draft?.themeId;
  }


  const gate = assertWebsitePublishGate({
    businessName,
    headline,
    primaryColor,
    accentColor,
  });
  if (!gate.ok) {
    return {
      ok: false,
      error: `Publish gate failed — missing: ${gate.missing.join(', ')}`,
      gate,
    };
  }

  const portalSlug = previewMode
    ? (preview as { portalSlug: string }).portalSlug
    : project.client.toLowerCase().includes('amanda') && !input.portalSlug
      ? 'amanda-catherine'
      : portalSlugFromFactoryProject(project, input.portalSlug);

  const { isSiteQuarantined } = await import('@/lib/site-quarantine');
  if (isSiteQuarantined(portalSlug)) {
    return {
      ok: false,
      error:
        'Public site is quarantined. Use concept preview + selected-concept wire; set EA_AMANDA_SITE_LIVE=1 only after Phase 2D cert.',
      portalSlug,
      gate,
    };
  }

  const target = digest({portalSlug, pack, selectedId, directedStory, businessName, subhead, headline, ctaLabel, primaryColor, accentColor, themeId, industry:project.industry, url:project.url});
  if (!context?.artifacts?.some(item => item.kind === 'website_site') || !inspectPremium(input.projectId, context.artifacts, target).every(item => item.accepted)) {
    return {ok:false, error:'Independent Master Premium evidence required for this website before publication.'};
  }

  let orgId: string | undefined;
  if (!previewMode) {
    const ensured = await ensureOrganizationForPortal({
      portalSlug,
      name: businessName,
      organizationName: businessName,
    });
    orgId = ensured.orgId;
    if (orgId.startsWith('org_')) {
      return {
        ok: false,
        error:
          'Could not create a durable organization for this site. Check Airtable Organizations, then retry.',
        portalSlug,
        gate,
      };
    }
  }

  const brief = pack.opportunityBrief;
  const hidden = brief?.hiddenOpportunities?.[0];
  const result = await provisionWebsitePortalSite({
    portalSlug,
    businessName,
    organizationName: businessName,
    ...(previewMode
      ? {
          previewProjectId: input.projectId,
        previewContext: (preview as { context: PreviewWebsitePublisherContext }).context,
        }
      : { organizationId: orgId }),
    tagline: subhead,
    headline,
    ctaLabel,
    primaryColor,
    accentColor,
    industry: directedStory?.industry || brief?.industry || project.industry,
    logoUrl: brand?.logoUrl,
    themeId,
    aboutBody: directedStory?.whoTheyAre || brief?.whoTheyAre || brief?.website?.purpose,
    existingWebsiteUrl: project.url,
    force: input.force !== false,
    whoTheyAre: directedStory?.whoTheyAre || brief?.whoTheyAre,
    mission: directedStory?.mission || brief?.website?.purpose || brief?.whoTheyAre,
    story: directedStory?.story || brief?.story,
    whyTheyExist: directedStory?.whyTheyExist || brief?.website?.purpose || brief?.whoTheyAre,
    whoTheyHelp: directedStory?.whoTheyHelp || brief?.primaryAudience,
    whyItMatters: directedStory?.whyItMatters || hidden?.businessImpact || brief?.story,
    whatChanges: directedStory?.whatChanges || hidden?.possibleFuture || brief?.recommendedStartingPoint,
    primaryAudience: directedStory?.primaryAudience || brief?.primaryAudience,
    differentiators:
      directedStory?.differentiators || (brief?.whatWeLearned || []).slice(0, 4),
    brandVoice: directedStory?.brandVoice,
    member: directedStory?.member
      ? directedStory.member
      : brief?.member
        ? {
            purpose: brief.member.purpose,
            whereYouAre: brief.member.talkingPoint || brief.member.purpose,
            whatNext: brief.nextSteps?.immediate,
            whatSuccessLooksLike: brief.member.businessValue,
          }
        : undefined,
  });

  if (!previewMode && result.ok && pack.opportunityBrief?.member) {
    try {
      await savePortalMemberHome(
        buildMemberHomeFromOpportunityBrief({
          portalSlug,
          organizationId: orgId!,
          organizationName: businessName,
          brief: pack.opportunityBrief,
        }),
      );
    } catch (err) {
      console.error('[factory-publish-website] member home save failed:', err);
    }
  }

  return {
    ...result,
    portalSlug,
    gate,
    directorGate: result.directorGate,
  };
}
