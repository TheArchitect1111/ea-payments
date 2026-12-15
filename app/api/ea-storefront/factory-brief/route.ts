import {NextRequest} from 'next/server';
import {requirePortalSessionFromRequest} from '@/lib/auth/resolve-portal-session';
import {findMembership} from '@/lib/memberships';
import {buildStorefrontFactoryBrief} from '@/lib/ea-storefront/factory-brief';

export const dynamic = 'force-dynamic';

function reply(body:unknown,status=200) {
  return Response.json(body,{
    status,
    headers:{'Cache-Control':'no-store'}
  });
}

export async function POST(req:NextRequest) {
  if (process.env.VERCEL_ENV === 'production')
    return reply({error:'Not found'},404);

  if (req.headers.get('origin') !== req.nextUrl.origin)
    return reply({error:'Origin rejected'},403);

  try {
    const session = await requirePortalSessionFromRequest(
      req,{realm:'portal'}
    );

    if (!session?.orgId || !session.email ||
        session.role !== 'owner')
      return reply({error:'Sign in required'},401);

    const member = await findMembership(session.email,session.orgId);

    if (member?.status !== 'active' ||
        member.role !== 'owner')
      return reply({error:'Forbidden'},403);

    const body = await req.json().catch(()=>null);

    if (!body ||
        typeof body.slug !== 'string' ||
        typeof body.clientName !== 'string' ||
        typeof body.industry !== 'string' ||
        body.clientName.length > 200 ||
        body.industry.length > 200 ||
        !Array.isArray(body.answers) ||
        body.answers.length > 30 ||
        body.answers.some((v:unknown)=>
          typeof v !== 'string' || v.length > 4000))
      return reply({error:'Invalid request'},400);

    let brief;

    try {
      brief = buildStorefrontFactoryBrief(
        body.slug,body.clientName,body.industry,body.answers
      );
    } catch {
      return reply({error:'Complete Factory project details required'},400);
    }

    return reply({
      ok:true,
      brief,
      status:'draft',
      productionAuthorized:false,
      paymentTaken:false
    });
  } catch {
    return reply({error:'Factory brief unavailable'},503);
  }
}
