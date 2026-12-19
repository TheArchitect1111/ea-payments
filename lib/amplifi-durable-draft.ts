
import { randomUUID } from 'node:crypto';
import { saveCampaignDurably } from '@/lib/creative-studio/campaign-store';
import { loadStudioRecordFromAirtable } from '@/lib/creative-studio/persistence';
import { GENERATION_VERSION } from '@/lib/creative-studio/generate-assets';
import type {
  CreativeCampaign, CampaignAsset, CampaignArchitecture, SocialPlatform
} from '@/lib/creative-studio/types';

type Draft = {
  title:string;
  architecture:CampaignArchitecture;
  posts:Array<{
    title:string;
    caption:string;
    callToAction:string;
    productId?:string;
    audienceId?:string;
    waveId?:string;
  }>;
};

export async function persistAmplifiDraft(
  draft:Draft,
  tenant:{organizationId:string;portalSlug:string}
) {
  if (!tenant.organizationId || !tenant.portalSlug ||
      draft.posts.length !== 5) {
    throw new Error('Invalid campaign draft');
  }

  const id = randomUUID();
  const now = new Date().toISOString();

  const platforms = [...new Set(
    draft.architecture.audiences.flatMap(a=>a.channels)
  )];

  if (!platforms.length) throw new Error('No campaign channels');

  const types:Record<SocialPlatform,CampaignAsset['type']> = {
    facebook:'social-facebook',
    instagram:'social-instagram',
    linkedin:'social-linkedin',
    x:'social-x'
  };

  const assets:CampaignAsset[] = draft.posts.flatMap((post,index)=>
    platforms.map(platform=>({
      id: id+'-'+index+'-'+platform,
      type:types[platform],
      label:post.title,
      channel:platform,
      status:'draft' as const,
      previewTitle:post.title,
      previewBody:post.caption,
      previewLayout:'social-feed' as const,
      portfolioPostIndex:index,
      conversionAction:post.callToAction,
      productId:post.productId,
      audienceId:post.audienceId,
      launchWaveId:post.waveId,
      approval:{status:'not-requested' as const}
    }))
  );

  const campaign:CreativeCampaign = {
    id,
    organizationId:tenant.organizationId,
    portalSlug:tenant.portalSlug,
    source:'amplifi-portal',
    goalId:'custom',
    goalLabel:'Amplifi campaign',
    story:draft.title,
    brief:{
      title:draft.title,
      audience:draft.architecture.audiences.map(a=>a.name).join(', '),
      callToAction:draft.architecture.defaultCallToAction.label,
      sponsors:[],
      summary:draft.title,
      missingFields:[]
    },
    strategy:{
      objective:draft.architecture.masterObjective,
      audience:draft.architecture.audiences.map(a=>a.name).join(', '),
      platforms,
      tone:'Customer brief',
      successMetric:'Engagement',
      contentPillars:[]
    },
    architecture:draft.architecture,
    assets,
    timeline:[],
    completionPercent:0,
    createdAt:now,
    updatedAt:now,
    generationVersion:GENERATION_VERSION
  };

  const saved = await saveCampaignDurably(campaign);
  if (!saved.durable) throw new Error('Durable save failed');

  const loaded = await loadStudioRecordFromAirtable<CreativeCampaign>('campaign',id);

  if (!loaded ||
      JSON.stringify(loaded) !== JSON.stringify(saved.campaign)) {
    throw new Error('Durable read-back failed');
  }

  return {id,durable:true};
}
