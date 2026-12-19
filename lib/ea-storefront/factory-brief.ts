import {generateEAFactoryProjectBrief,EA_FACTORY_PROTOCOLS}
  from '@/lib/ea-factory';
import {resolveOfferingWorkflow} from './workflow';

export function buildStorefrontFactoryBrief(
  slug:string,
  clientName:string,
  industry:string,
  answers:string[]
) {
  const workflow = resolveOfferingWorkflow(slug);

  if (!workflow || workflow.engine !== 'factory')
    throw new Error('Factory offering required');

  if (!clientName.trim() || !industry.trim() ||
      answers.length !== workflow.requiredInputs.length ||
      answers.some(value=>!value.trim()))
    throw new Error('Complete project details required');

  const mission = workflow.requiredInputs
    .map((label,index)=>label+': '+answers[index])
    .join('\n');

  return generateEAFactoryProjectBrief({
    clientName:clientName.trim(),
    organization:clientName.trim(),
    industry:industry.trim(),
    mission,
    goals:[workflow.title],
    desiredOutcome:workflow.delivery,
    selectedProtocolIds:EA_FACTORY_PROTOCOLS.map(p=>p.id)
  });
}
