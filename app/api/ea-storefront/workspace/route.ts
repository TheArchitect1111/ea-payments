import {NextRequest} from 'next/server';
import {requirePortalSessionFromRequest} from '@/lib/auth/resolve-portal-session';
import {findMembership} from '@/lib/memberships';
import {findOrganizationByPortalSlug} from '@/lib/organizations';
import {cardFeatureEnabled} from '@/src/bricks/ea-connect-digital-cards/runtime.mjs';

export const dynamic = 'force-dynamic';

function reply(body:unknown,status=200) {
  return Response.json(body,{
    status,
    headers:{'Cache-Control':'no-store'}
  });
}

export async function GET(req:NextRequest) {
  if (process.env.VERCEL_ENV === 'production')
    return reply({error:'Not found'},404);

  const session = await requirePortalSessionFromRequest(
    req,{realm:'portal'}
  );

  if (!session?.orgId || !session.email ||
      !session.slug || session.role !== 'owner')
    return reply({error:'Sign in required'},401);

  try {
    const org = await findOrganizationByPortalSlug(session.slug);
    const member = await findMembership(session.email,session.orgId);

    if (!org || org.id !== session.orgId ||
        org.status !== 'Active' ||
        member?.status !== 'active' ||
        member.role !== 'owner')
      return reply({error:'Workspace unavailable'},403);

    return reply({
      digitalCard:cardFeatureEnabled(session.slug)
        ? '/portal/'+encodeURIComponent(session.slug)+'/connect/cards'
        : null,
      amplifi:'/portal/'+encodeURIComponent(session.slug)+'/amplifi',
      resources:'/portal/'+encodeURIComponent(session.slug)+'/resources'
    });
  } catch {
    return reply({error:'Workspace unavailable'},503);
  }
}
