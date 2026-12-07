import {readBrickRecord,writeBrickRecord,type BrickTenant} from '@/lib/bricks/durable';
import {loadTenantInstall} from '@/lib/modules/tenant-install';
import {createCaptureFamily,type CaptureKind} from './capture-family-engine';
export {CaptureKind} from './capture-family-engine';
async function admitted(tenant:BrickTenant,kind:CaptureKind){
  const j=await loadTenantInstall(tenant.organizationId);
  if(!j||j.portalSlug!==tenant.portalSlug||j.state!=='installed'||!j.admitted.includes(kind))
    throw new Error('Certified tenant module admission required');
}

export const {submitCapture,readCapture,progressCapture}=createCaptureFamily({admit:admitted,read:readBrickRecord,write:writeBrickRecord});
