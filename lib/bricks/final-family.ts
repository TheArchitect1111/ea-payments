import {readBrickRecord,writeBrickRecord,type BrickTenant} from './durable';
import {loadTenantInstall} from '@/lib/modules/tenant-install';
import {createFinalFamily,type FinalKind} from './final-family-engine';
export {FinalKind} from './final-family-engine';
async function admitted(t:BrickTenant,k:FinalKind){
 const j=await loadTenantInstall(t.organizationId);
 if(!j||j.portalSlug!==t.portalSlug||j.state!=='installed'||!j.admitted.includes(k))throw Error('Module admission required');
}
// Preserve existing production-facing API and storage contract.
export const {saveFinal,readFinal,listFinal,transitionFinal,finalDefaults,generateFinal}=createFinalFamily({admit:admitted,read:readBrickRecord,write:writeBrickRecord});
