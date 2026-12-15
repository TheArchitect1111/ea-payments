import { buildStudioPlan, type StudioBrief } from '@/lib/studio/production';
import { routeRenderers } from '@/lib/studio/renderers';
import { resolveOfferingWorkflow } from './workflow';

export function prepareStorefrontStudioPlan(slug: string, inputs: unknown) {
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
    return {
      status: 'BLOCKED',
      blockers: ['Artifact-specific production contract required'],
      offering: slug,
      expectedDelivery: workflow.delivery,
    };
  }

  const brief: StudioBrief = {
    title: workflow.title,
    projectType,
    facts: inputs.slice(0, workflow.requiredInputs.length).map((item) => item.value),
    assets: inputs
      .filter((item) => item.authorized === true)
      .map(() => ({ id: 'customer-image', kind: 'photo', approved: true, label: 'Authorized artwork' })),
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
    renderers: routeRenderers({
      projectType,
      direction: plan.direction,
    }),
    expectedDelivery: workflow.delivery,
  };
}
