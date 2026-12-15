import { siteCopy } from './services';
import { isFactoryPreviewStorageEnabled } from '../factory-synthetic-project-access.mjs';
import { provisionWebsitePortalSite } from '../provision-website-portal';

export async function activateSite(input: {
  projectId: string;
  slug: string;
  actor: { email: string; role: string };
  tenant: string;
  files: { name: string; data: string }[];
}) {
  if (!isFactoryPreviewStorageEnabled() || !['admin', 'owner'].includes(input.actor.role))
    throw Error('Preview admin required');
  const copy = siteCopy.parse(
    JSON.parse(input.files.find((f) => f.name === 'site-copy.txt')?.data || 'null'),
  );
  const [who, mission, audience, stakes, outcome] = copy.story.split('\n').map((x) => x.trim());
  if (!who || !mission || !audience || !stakes || !outcome)
    throw Error('Complete the website story before publication');
  const result = await provisionWebsitePortalSite({
    portalSlug: input.slug,
    previewProjectId: input.projectId,
    previewContext: { organizationId: input.tenant, actor: input.actor },
    businessName: copy.name,
    headline: copy.headline,
    tagline: who,
    aboutBody: copy.story,
    whoTheyAre: who,
    whoTheyHelp: audience,
    primaryAudience: audience,
    whyItMatters: stakes,
    whatChanges: outcome,
    mission,
    whyTheyExist: mission,
    story: copy.story,
    ctaLabel: copy.action,
    primaryColor: copy.color,
    force: false,
  });
  if (!result.ok || !result.siteUrl) throw Error(result.error || 'Director publication unavailable');
  return result.siteUrl;
}
