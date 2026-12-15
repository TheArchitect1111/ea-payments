import {createWorkOrder}
  from '@/lib/factory-work-order.mjs';
import {websiteBuilder}
  from '@/lib/factory-builders/website-builder.mjs';
import {portalBuilder}
  from '@/lib/factory-builders/portal-builder.mjs';
import {wrapBuilderWithExecutionContract}
  from '@/lib/factory-execution-contract.mjs';
import {resolveOfferingWorkflow} from './workflow';

export function manufactureStorefrontDraft(
  projectId:string,
  order:{id:string;offering:string;inputs:unknown}
) {
  const workflow = resolveOfferingWorkflow(order.offering);

  if (!workflow) throw new Error('Unknown offering');

  const builder =
    ['websites','portfolio'].includes(order.offering)
      ? websiteBuilder :
    order.offering === 'portals'
      ? portalBuilder : null;

  if (!builder) return {
    status:'requires-specialized-builder',
    deliveryBlocked:true,
    offering:order.offering
  };

  if (!Array.isArray(order.inputs))
    throw new Error('Invalid manufacturing inputs');


  const requirements = workflow.requiredInputs.map(
    (label,index)=>{
      const input = (order.inputs as unknown[])[index];

      if (!input || typeof input !== 'object')
        throw new Error('Missing customer requirement');

      const item = input as Record<string,unknown>;

      if (item.label !== label ||
          typeof item.value !== 'string' ||
          !item.value.trim())
        throw new Error('Invalid customer requirement');

      return {
        label,
        value:item.value.trim()
      };
    }
  );

  const at = new Date().toISOString();

  const sourceId = 'storefront-intake-'+order.id;

  const workOrder = createWorkOrder({
    id:'storefront-'+order.id,
    projectId,
    type:builder.workOrderType,
    title:workflow.title,
    summary:workflow.delivery,
    status:'ready',
    createdAt:at,
    acceptanceCriteria:[
      ...workflow.requiredInputs.map(
        label=>'Verify customer requirement: '+label
      ),
      'Verify approved brand assets',
      'Verify mobile and desktop presentation',
      'Verify complete customer deliverable'
    ],
    payload:{
      storefrontOrderId:order.id,
      customerInputReference:order.id,
      requirementCount:requirements.length
    },
    provenance:{
      capabilityId:'planning',
      sourceArtifactIds:[sourceId],
      seedClient:'Storefront customer',
      collectedAt:at
    }
  });

  const result = wrapBuilderWithExecutionContract(builder)
    .build(workOrder,{
      projectId,
      seedClient:'Storefront customer',
      artifacts:[{
        id:sourceId,
        kind:'organization_profile',
        providerId:'storefront',
        provenance:{
          capabilityId:'discovery',
          sourceType:'customer_intake',
          sourceArtifactIds:[],
          collectedAt:at
        },
        data:{
          storefrontOrderId:order.id,
          offering:order.offering,
          requirementLabels:requirements.map(r=>r.label),
          requirementCount:requirements.length
        }
      }]
    },at);

  if (!result?.ok || !result.executionContract ||
      !result.deliveryBlocked)
    throw new Error('Manufacturing contract not satisfied');

  return {
    status:'structured-draft-generated',
    builder:builder.id,
    sourceId,
    inputReference:order.id,
    requirementCount:requirements.length,
    artifacts:result.drafts,
    executionContract:result.executionContract,
    deliveryBlocked:true,
    productionAuthorized:false,
    fulfillmentComplete:false
  };
}
