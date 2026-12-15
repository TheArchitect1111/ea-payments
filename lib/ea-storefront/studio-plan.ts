import { buildStudioPlan, type StudioBrief } from '@/lib/studio/production';
import { routeRenderers } from '@/lib/studio/renderers';
import { resolveOfferingWorkflow } from './workflow';

export function prepareStorefrontStudioPlan(slug: string, inputs: unknown, outputs: string[] = []) {
  const workflow = resolveOfferingWorkflow(slug);

  if (!workflow?.capabilities.includes('design-studio')) return null;

  if (!Array.isArray(inputs)) throw new Error('Invalid Studio inputs');

  const projectType =
    slug === 'presentations'
      ? 'presentation'
      : slug === 'invitations' || slug === 'celebration-kit'
        ? 'event-creative'
        : null;

  if (!projectType) {
    const contracts: Record<string, string[]> = {
      headshots: ['portrait.jpg'],
      'business-launch-kit': ['wordmark.svg', 'launch.svg', 'business-card.svg', 'brand-guide.html'],
      'career-kit': ['resume.html', 'experience.txt', 'cover-letter.txt', 'profile.txt', 'career-kit.pdf'],
      'media-kit': ['press.html', 'media-kit.pdf'],
      'brand-identity': ['wordmark.svg', 'brand-guide.html'],
      'marketing-design': ['social.svg', 'story.svg'],
      'memory-book': ['memories.html', 'memory-book.pdf'],
      'vision-board': ['vision.html'],
      'greeting-cards': ['greeting.svg'],
      'digital-art': ['composition.svg'],
      planners: ['week.html', 'planners.pdf'],
    };
    const required = contracts[slug];
    const blockers: string[] = [];
    if (!required) blockers.push('Specialist acceptance required');
    else for (const name of required) if (!outputs.includes(name)) blockers.push('Missing ' + name);
    if (
      ['memory-book', 'media-kit', 'headshots'].includes(slug) &&
      !inputs.some((i) => i.authorized === true)
    )
      blockers.push('Photo authorization required');
    return {
      status: blockers.length ? 'BLOCKED' : 'REVIEW_REQUIRED',
      blockers,
      offering: slug,
      expectedDelivery: workflow.delivery,
      outputs,
      requiredChecks: [
        'Verify approved content and artwork',
        'Review every file for readability, fit, and completeness',
        'Check mobile, desktop and applicable print output',
      ],
    };
  }

  const brief: StudioBrief = {
    title: workflow.title,
    projectType,
    facts: inputs.slice(0, workflow.requiredInputs.length).map((item) => item.value),
    assets: [
      ...inputs
        .filter((item) => item.authorized === true)
        .map((item) => ({
          id: 'customer-image',
          kind: item.kind === 'logo' ? ('logo' as const) : ('photo' as const),
          approved: true,
          label: 'Authorized artwork',
        })),
      ...(outputs.includes('event-qr.svg')
        ? [{ id: 'event-link', kind: 'qr' as const, approved: true, label: 'Customer event link' }]
        : []),
    ],
    audience: inputs[0].value,
    referenceSignals: [inputs[2].value],
    outputs: slug === 'presentations' ? ['PDF'] : ['SVG'],
    nonNegotiables: [
      'Use only approved customer assets',
      'Verify submitted facts before rendering',
      'No publication without visual quality acceptance',
    ],
  };

  const plan = buildStudioPlan(brief);

  return {
    ...plan,
    status:
      plan.status === 'READY_TO_RENDER' &&
      outputs.includes(slug === 'presentations' ? 'presentations.pdf' : 'invitation.svg')
        ? 'REVIEW_REQUIRED'
        : 'BLOCKED',
    renderers: routeRenderers({
      projectType,
      direction: plan.direction,
    }),
    expectedDelivery: workflow.delivery,
  };
}
