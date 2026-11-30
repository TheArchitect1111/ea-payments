import {notFound} from 'next/navigation';
import {requirePortalModule} from '@/lib/modules/portal-modules';
import {findOrganizationByPortalSlug} from '@/lib/organizations';
import {findMembership} from '@/lib/memberships';
import {loadTenantInstall} from '@/lib/modules/tenant-install';
import {roleAtLeast,PLATFORM_ROLES} from '@/lib/rbac';
import CardPreview from './CardPreview';
import CardEditor from './CardEditor';
import {cardFeatureEnabled} from '@/src/bricks/ea-connect-digital-cards/runtime.mjs';
export const dynamic='force-dynamic';
export default async function DigitalCardPreview({params}:{params:Promise<{slug:string}>}){
 const {slug}=await params;
 // Deliberately disabled in production and for every tenant unless explicitly configured in Preview.
 if(process.env.VERCEL_ENV!=='preview'||process.env.EA_CONNECT_CARD_PREVIEW!=='true'||!process.env.EA_CONNECT_CARD_PREVIEW_TENANT||slug!==process.env.EA_CONNECT_CARD_PREVIEW_TENANT)notFound();
 const {session}=await requirePortalModule(slug,'connect');
 const org=await findOrganizationByPortalSlug(slug);
 if(!org||session.orgId!==org.id||!session.email||!session.role||!PLATFORM_ROLES.includes(session.role)||!roleAtLeast(session.role,'staff'))notFound();
 const membership=await findMembership(session.email,org.id);
 const install=await loadTenantInstall(org.id);
 if(membership?.status!=='active'||!roleAtLeast(membership.role,'staff')||!install||install.portalSlug!==slug||install.state!=='installed'||!install.admitted.includes('connect'))notFound();
 return cardFeatureEnabled(slug)? <CardEditor slug={slug}/> : <CardPreview/>;
}
