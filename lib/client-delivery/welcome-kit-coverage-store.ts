import 'server-only';
import {resolvePortalModuleAccess} from '@/lib/modules/portal-modules';
import {PLATFORM_ROLES,type PlatformRole} from '@/lib/rbac';
import type {FactoryProject} from '@/lib/factory-project-store';
import type {LiveRecord} from '@/lib/ea-principal-live-policy';
import {evaluateWelcomeKitCoverage} from './welcome-kit-coverage.mjs';
export async function requireCompleteWelcomeKit(input:{project:FactoryProject;release:LiveRecord;role:string;kit:unknown;portalSlug:string;organizationId:string;packagePurchased?:string;commerceOfferId?:string}){
 if(!PLATFORM_ROLES.includes(input.role as PlatformRole))throw Error('Invalid guide role');
 const access=await resolvePortalModuleAccess({orgId:input.organizationId,slug:input.portalSlug,role:input.role as PlatformRole,packagePurchased:input.packagePurchased,commerceOfferId:input.commerceOfferId});
 const modules=access.enabledCapabilities.filter(c=>input.release.payload.admitted.includes(c.moduleId)).map(c=>({id:c.moduleId,route:c.route}));
 if(!modules.some(m=>m.id==='training'))throw Error('Verified training entitlement required');
 const coverage=evaluateWelcomeKitCoverage({kit:input.kit,context:input.project.context,modules,portalSlug:input.portalSlug});
 if(!coverage.ok)throw Error('Welcome kit essentials or role-specific module evidence incomplete');
 return coverage;
}
