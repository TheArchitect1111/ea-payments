import type { EACPLaunchRecord } from '@/lib/eacp-launch';

type EACPPreviewProjectSeed = Pick<
  EACPLaunchRecord,
  'id' | 'client' | 'goal' | 'deliverable' | 'industry' | 'notes'
>;

export function previewProjectIdForLaunch(launchId: string): string {
  if (!/^launch-[0-9]+-[a-z0-9]{6}$/.test(launchId)) {
    throw new TypeError('EACP launch ID cannot be mapped to a Preview project ID.');
  }
  const suffix = launchId
    .toLowerCase()
    .replace(/^launch-/, '')
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 63);
  if (!/^[a-z0-9][a-z0-9-]{2,62}$/.test(suffix)) {
    throw new TypeError('EACP launch ID cannot be mapped to a Preview project ID.');
  }
  return `proj-syn-${suffix}`;
}

export function previewProjectStateForLaunch(launch: EACPPreviewProjectSeed): Record<string, unknown> {
  const seed = {
    client: launch.client,
    goal: launch.goal,
    deliverable: launch.deliverable,
    industry: launch.industry,
    notes: launch.notes,
    attachments: [],
    source: 'admin',
  };
  return {
    eacpLaunchId: launch.id,
    client: launch.client,
    goal: launch.goal,
    deliverable: launch.deliverable,
    industry: launch.industry,
    notes: launch.notes,
    pipelineStatus: 'COMPLETE',
    seed,
    context: {
      schemaVersion: 1,
      seed,
      outputs: [],
      artifacts: [],
    },
  };
}

export function previewProjectIdForStorefrontOrder(
  orderId:string
):string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId))
    throw new TypeError('Invalid storefront order identity');

  return 'proj-syn-'+orderId.toLowerCase();
}
