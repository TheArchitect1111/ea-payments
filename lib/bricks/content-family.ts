import {readBrickRecord,writeBrickRecord,type BrickTenant} from './durable';
import {loadTenantInstall} from '@/lib/modules/tenant-install';
import {createContentFamily,type ContentKind} from './content-family-engine';
export {ContentKind,type ContentRole} from './content-family-engine';
async function admitted(t:BrickTenant,k:ContentKind){const j=await loadTenantInstall(t.organizationId);
 if(!j||j.portalSlug!==t.portalSlug||j.state!=='installed'||!j.admitted.includes(k))throw Error('Content tenant not admitted');}

export const {saveContent,readContent,listContent,generateReport,finishReport,contentDefaults}=createContentFamily({admit:admitted,read:readBrickRecord,write:writeBrickRecord});
