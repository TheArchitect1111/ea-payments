import {findMembership} from '@/lib/memberships';
import {getEffectiveLegalDocument} from '@/lib/trust-engine/version-overlay';
import { NextRequest } from 'next/server';
import {
  requirePortalSessionFromRequest
} from '@/lib/auth/resolve-portal-session';
import {
  legalQuery
} from '@/lib/trust-engine/native-agreement-store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const headers = {'Cache-Control':'no-store'};

function reply(body: unknown, status = 200) {
  return Response.json(body, {status, headers});
}

async function authorize(req: NextRequest) {
  const session = await requirePortalSessionFromRequest(
    req, {realm:'portal'}
  );

  if (!session?.orgId || !session.sub ||
      !session.email || !session.slug ||
      session.role !== 'owner') return null;

  const member = await findMembership(
    session.email,session.orgId
  );

  if (!member || member.status !== 'active' ||
      member.role !== 'owner') return null;

  return {
    organizationId: session.orgId,
    clientId: 'portal_' + session.slug,
    subject: session.sub,
    email: session.email
  };
}

const validId = (id: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

export async function GET(
  req: NextRequest,
  {params}: {params: Promise<{id:string}>}
) {
  if (process.env.VERCEL_ENV === 'production')
    return reply({error:'Not found'},404);

  const identity = await authorize(req);
  if (!identity) return reply({error:'Unauthorized'},401);

  const {id} = await params;
  if (!validId(id)) return reply({error:'Not found'},404);

  try {


    const result = await legalQuery(identity, `
      select a.id, a.document_type, a.document_version,
        a.document_text, a.document_hash,
        r.signed_at, r.signer_name
      from ea_legal.agreements a
      left join ea_legal.signature_receipts r
        on r.agreement_id = a.id
      where a.id = $1 and a.organization_id = $2
        and a.client_id = $3 and a.signer_subject = $4
        and lower(a.signer_email) = lower($5)
    `, [
      id, identity.organizationId, identity.clientId,
      identity.subject, identity.email
    ]);

    if (!result.rows[0])
      return reply({error:'Not found'},404);

    return reply({agreement:result.rows[0]});
  } catch {
    return reply({error:'Agreement service unavailable'},503);
  }
}

export async function POST(
  req: NextRequest,
  {params}: {params: Promise<{id:string}>}
) {
  if (process.env.VERCEL_ENV === 'production')
    return reply({error:'Not found'},404);

  if (req.headers.get('origin') !== req.nextUrl.origin)
    return reply({error:'Origin rejected'},403);

  const identity = await authorize(req);
  if (!identity) return reply({error:'Unauthorized'},401);

  const {id} = await params;
  if (!validId(id)) return reply({error:'Not found'},404);

  let body;
  try {body = await req.json();}
  catch {return reply({error:'Invalid request'},400);}

  if (
    !body ||
    typeof body.signerName !== 'string' ||
    body.signerName.trim().length < 2 ||
    body.signerName.length > 200 ||
    typeof body.documentHash !== 'string' ||
    !/^[a-f0-9]{64}$/.test(body.documentHash) ||
    body.consent !== true
  ) {
    return reply({error:'Invalid signature request'},400);
  }

  try {



    const current = await legalQuery(identity,`
      select document_type,document_version
      from ea_legal.agreements
      where id=$1::uuid
    `,[id]);

    const document = current.rows[0];

    if (!document)
      return reply({error:'Not found'},404);

    const effective = getEffectiveLegalDocument(
      document.document_type
    );

    if (!effective ||
        effective.version !== document.document_version)
      return reply({error:'Agreement version superseded'},409);

    const result = await legalQuery(identity, `
      select * from ea_legal.execute_agreement(
        $1::uuid,$2,$3,$4,$5,$6,$7,$8
      )
    `, [
      id, identity.organizationId, identity.clientId,
      identity.subject, identity.email,
      body.signerName.trim(), body.documentHash, true
    ]);

    const receipt = result.rows[0];

    if (!receipt || receipt.agreement_id !== id ||
        receipt.document_hash !== body.documentHash)
      return reply({error:'Receipt not verified'},503);

    return reply({ok:true, receipt});
  } catch {
    return reply({error:'Agreement execution unavailable'},503);
  }
}
