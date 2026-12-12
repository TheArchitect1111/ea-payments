import {requirePortalModule} from '@/lib/modules/portal-modules';
import {loadApprovedWelcomeKit} from '@/lib/client-delivery/approved-welcome-kit-store';
import {welcomeKitPlainText} from '@/lib/client-delivery/approved-welcome-kit.mjs';
export const dynamic='force-dynamic';
export async function GET(_request:Request,{params}:{params:Promise<{slug:string}>}) {
  const {slug}=await params;
  const {session}=await requirePortalModule(slug,'training');
  if(!session.orgId||!session.role)return new Response('Unavailable',{status:404});
  const kit=await loadApprovedWelcomeKit({organizationId:session.orgId,portalSlug:slug},session.role);
  if(!kit)return new Response('Unavailable',{status:404,headers:{'Cache-Control':'private, no-store'}});
  return new Response(welcomeKitPlainText(kit),{headers:{'Content-Type':'text/plain; charset=utf-8','Content-Disposition':'attachment; filename="welcome-kit.txt"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':'sandbox'}});
}
