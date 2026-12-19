import {
  buildFactoryDeliveryArtifact,
  FactoryDeliveryAction
} from '@/lib/factory-preview-delivery-artifact';
import {createHash} from 'node:crypto';
import {resolveOfferingWorkflow} from './workflow';

export function prepareStorefrontDelivery(
  organizationId:string,
  projectId:string,
  offering:string,
  documents:Array<{
    key:string;
    title:string;
    body:string;
  }>
) {
  const workflow = resolveOfferingWorkflow(offering);

  if (!workflow)
    throw new Error('Unknown storefront offering');

  const request = FactoryDeliveryAction.parse({
    action:'prepare',
    title:workflow.title,
    documents
  });

  if (request.action !== 'prepare')
    throw new Error('Invalid delivery preparation');

  const artifact = buildFactoryDeliveryArtifact(
    organizationId,
    projectId,
    request
  );

  return {
    artifact,
    sha256:createHash('sha256')
      .update(artifact)
      .digest('hex'),
    status:'prepared-draft',
    approvalRequired:true,
    published:false,
    fulfillmentComplete:false
  };
}
