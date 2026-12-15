import { NextRequest } from 'next/server';
import { requirePortalSessionFromRequest } from '@/lib/auth/resolve-portal-session';
import { legalQuery } from '@/lib/trust-engine/native-agreement-store';

export const dynamic = 'force-dynamic';

export async function GET(req:NextRequest) {
  const headers = {'Cache-Control':'no-store'};

  if (process.env.VERCEL_ENV === 'production')
    return Response.json({error:'Not found'},{status:404,headers});

  const session = await requirePortalSessionFromRequest(
    req,{realm:'portal'}
  );

  if (!session?.orgId || !session.sub ||
      !session.email || session.role !== 'owner')
    return Response.json({error:'Unauthorized'},{status:401,headers});

  try {


    const result = await legalQuery({
        organizationId:session.orgId,
        clientId:'portal_'+session.slug,
        subject:session.sub,
        email:session.email
      }, `
      select a.id,a.project_id,a.document_type,
        a.document_version,a.issued_at,r.signed_at
      from ea_legal.agreements a
      left join ea_legal.signature_receipts r
        on r.agreement_id=a.id
      where a.organization_id=$1 and a.client_id=$2
        and a.signer_subject=$3
        and lower(a.signer_email)=lower($4)
      order by a.issued_at desc
    `,[session.orgId,'portal_'+session.slug,
        session.sub,session.email]);

    return Response.json({
      agreements:result.rows
    },{headers});

  } catch {
    return Response.json(
      {error:'Agreement service unavailable'},
      {status:503,headers}
    );
  }
}
