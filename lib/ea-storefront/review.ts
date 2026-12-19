import { getEACPLaunch } from '../eacp-launch';
import { allowed } from './access';
import { unseal } from './package';
import { previewProjectIdForStorefrontOrder } from '../eacp-preview-project';

type Scope = {
  organizationId: string;
  previewOrganizationId: string;
  actor: { email: string };
  portalSlug?: string;
};
type Project = {
  projectId: string;
  organizationId: string;
  portalSlug: string;
  status: string;
  state: Record<string, unknown>;
};
export async function reviewPackage(project: Project, scope: Scope) {
  const {
    storefrontOrderId: id,
    eacpLaunchId: launchId,
    storefrontOffering: slug,
    sealedPackage: data,
    packageDigest,
  } = project.state;
  const tenant = scope.previewOrganizationId;
  if (
    !scope.portalSlug ||
    project.portalSlug !== scope.portalSlug ||
    project.organizationId !== tenant ||
    project.status !== 'ACTIVE' ||
    typeof id !== 'string' ||
    typeof launchId !== 'string' ||
    typeof slug !== 'string' ||
    typeof data !== 'string' ||
    previewProjectIdForStorefrontOrder(id) !== project.projectId
  )
    throw Error('Project mismatch');
  if (!(await allowed(scope.organizationId, scope.portalSlug, slug))) throw Error('Entitlement required');
  const launch = await getEACPLaunch(launchId, { actor: scope.actor, organizationId: tenant });
  if (
    launch?.storefrontOrderId !== id ||
    launch.client !== scope.portalSlug ||
    launch.status !== 'approved' ||
    launch.approvalRecord.status !== 'approved'
  )
    throw Error('Approval required');
  const result = unseal(tenant, project.projectId, data);
  if (result.sha256 !== packageDigest) throw Error('Package mismatch');
  const hasFile = (name: string) => result.files.some((f) => f.name === name);
  const required: Record<string, string[]> = {
    websites: ['index.html', 'site-copy.txt'],
    portals: ['member-tasks.txt', 'privacy.txt', 'workspace.html'],
    automation: ['process-steps.txt', 'approval-rules.txt', 'systems.txt'],
    'digital-card': ['contact.vcf', 'private-contact.txt'],
    'customer-acquisition': ['campaign-copy.txt', 'campaign-plan.txt', 'posts.html'],
    headshots: ['portrait.jpg'],
  };
  if (required[slug]?.some((name) => !hasFile(name))) throw Error('Incomplete service package');
  if (slug === 'customer-acquisition') {
    const plan = JSON.parse(result.files.find((f) => f.name === 'campaign-plan.txt')!.data);
    if (!plan.audiences?.[0]?.channels?.length || !plan.defaultCallToAction?.url)
      throw Error('Approved channel and campaign link required');
  }
  const studio = project.state.studioPlan as { status?: string } | null;
  return { ...result, slug, studioBlocked: !!studio && studio.status !== 'REVIEW_REQUIRED' };
}
// These files can be reviewed as standalone downloads. Service activations,
// identity work and products with outstanding Studio gates cannot be auto-released.
export const downloadable = (slug: string) =>
  [
    'websites',
    'portals',
    'digital-card',
    'headshots',
    'automation',
    'customer-acquisition',
    'business-launch-kit',
    'media-kit',
    'career-kit',
    'invitations',
    'celebration-kit',
    'planners',
    'resources',
    'greeting-cards',
    'digital-art',
    'vision-board',
    'brand-identity',
    'marketing-design',
    'presentations',
    'portfolio',
    'memory-book',
  ].includes(slug);
