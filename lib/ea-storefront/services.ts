import { createSingleCampaignArchitecture } from '../creative-studio/campaign-architecture';
import { createGrowthCampaign } from '../bricks/amplifi/brick.js';
import { cleanFields } from '@/src/bricks/ea-connect-digital-cards/core.mjs';
import { z } from 'zod';

export function privateContact(first: string) {
  const [name, ...contact] = first.split(/\r?\n/).map((s) => s.trim());
  return cleanFields({
    name,
    email: contact.find((x) => x.includes('@')),
    phone: contact.find((x) => /^[+0-9 ()-]+$/.test(x)),
    website: contact.find((x) => x.startsWith('https://')),
    showPhone: false,
    showEmail: false,
    showWebsite: false,
  });
}
export const siteCopy = z
  .object({
    name: z.string().trim().min(1).max(100),
    headline: z.string().trim().min(1).max(160),
    story: z.string().trim().min(1).max(1800),
    action: z.string().trim().min(1).max(64),
    color: z.string().regex(/^#[a-f0-9]{6}$/i),
  })
  .strict();
export function siteDetails(values: string[], color: string) {
  const [name, ...heading] = values[0].split('\n');
  return siteCopy.parse({
    name,
    headline: heading.join(' ').trim() || name,
    story: values[1],
    action: values[2],
    color,
  });
}
export function campaign(values: string[]) {
  const [audience, offer, channel] = values;
  const [title, ...lines] = offer.split('\n');
  const url = lines.find((s) => /^https:\/\//.test(s))?.trim();
  if (url) {
    const parsed = new URL(url);
    if (parsed.username || parsed.password) throw Error('Public URL required');
  }
  const channels = (['instagram', 'facebook', 'linkedin', 'x'] as const).filter((name) =>
    channel
      .toLowerCase()
      .split(/[^a-z]+/)
      .includes(name),
  );
  const framework = createGrowthCampaign(title);
  const plan = createSingleCampaignArchitecture({
    masterName: title,
    objective: offer,
    audience,
    platforms: channels,
    ctaLabel: 'Learn more',
    ctaUrl: url,
  });
  const highlights = lines.filter((s) => s.trim() && !s.startsWith('https://'));
  const posts = [
    'Introducing ' + title + ' for ' + audience + '.',
    'What would you like to know about ' + title + '? Send us your questions.',
    'Planning your next step? Explore ' + title + ' and see whether it fits your goals.',
    'Interested in ' + title + '? Ask us about availability and what to expect.',
    'A reminder for ' + audience + ' — you can still ask us about ' + title + '.',
  ].map((copy, i) =>
    [copy, highlights[i] || '', url || 'Contact us for details.'].filter(Boolean).join('\n'),
  );
  if (posts.length !== framework.posts || !framework.requiresApproval)
    throw Error('Campaign contract unavailable');
  return { plan, posts, channels };
}
