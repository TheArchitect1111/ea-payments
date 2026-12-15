import { NextRequest } from 'next/server';
import { guardAdminApi } from '@/lib/api/admin-route';
import { getClientLegalProfile } from '@/lib/trust-engine/client-store';
import { legalQuery } from '@/lib/trust-engine/native-agreement-store';
import { hashAgreement } from '@/lib/trust-engine/native-agreement-contract';
import { loadLegalMarkdown } from '@/lib/legal/load-legal-source';
import { getLegalDocument } from '@/lib/trust-engine/legal-pack';
import { EA_INTERNAL_ORG_ID } from '@/lib/platform-store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function reply(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: {'Cache-Control':'no-store'}
  });
}

export async function POST(req: NextRequest) {
  if (process.env.VERCEL_ENV === 'production')
    return reply({error:'Not found'},404);

  if (req.headers.get('origin') !== req.nextUrl.origin)
    return reply({error:'Origin rejected'},403);

  const admin = await guardAdminApi(req);
  if (!admin.ok) return reply({error:'Unauthorized'},admin.status);

  if (admin.user.role !== 'owner' ||
      admin.user.orgId !== EA_INTERNAL_ORG_ID)
    return reply({error:'Forbidden'},403);

  let body;
  try {body = await req.json();}
  catch {return reply({error:'Invalid request'},400);}

  if (!body || typeof body.clientId !== 'string' ||
      !/^portal_[a-z0-9-]+$/.test(body.clientId) ||
      typeof body.projectId !== 'string' ||
      !/^proj-syn-[a-z0-9-]+$/.test(body.projectId) ||
      !['msa','sow'].includes(body.documentType) ||
      body.approvedForIssue !== true)
    return reply({error:'Invalid issuance request'},400);

  try {
    const profile = await getClientLegalProfile(body.clientId);

    if (!profile || !profile.acceptanceHistory.length ||
        !profile.organizationId || !profile.userId ||
        !/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(profile.userId))
      return reply({error:'Recipient not verified'},404);

    const doc = getLegalDocument(body.documentType);

    if (!doc || doc.status !== 'active' || doc.version !== '1.0')
      return reply({error:'Document unavailable'},409);

    let documentText = loadLegalMarkdown(doc.sourcePath);

    if (body.documentType === 'msa') {
      documentText += '\n\n## Designated client\n' +
        profile.organizationName + '\n' +
        profile.userId + '\nProject: ' + body.projectId;
    } else {
      const fields = [
        'legalName','primaryContact','projectName','offer',
        'objectives','scope','exclusions','timeline',
        'acceptance','fees','paymentSchedule','expenses'
      ];

      if (fields.some(key =>
        typeof body.details?.[key] !== 'string' ||
        !body.details[key].trim() ||
        body.details[key].length > 8000
      )) return reply({error:'Completed SOW details required'},400);

      const details = body.details;

      documentText = [
        '# Statement of Work',
        'Ascension Systems',
        'Version: ' + doc.version,
        'Client: ' + details.legalName,
        'Contact: ' + details.primaryContact,
        'Email: ' + profile.userId,
        'Project ID: ' + body.projectId,
        'Project: ' + details.projectName,
        'Offering: ' + details.offer,
        'Objectives: ' + details.objectives,
        'Scope: ' + details.scope,
        'Exclusions: ' + details.exclusions,
        'Timeline: ' + details.timeline,
        'Acceptance: ' + details.acceptance,
        'Fees: ' + details.fees,
        'Payment schedule: ' + details.paymentSchedule,
        'Expenses: ' + details.expenses,
        'Client responsibilities: Provide approved content, assets, access and timely decisions.',
        'Material scope changes require a written change order.',
        'This SOW incorporates the applicable Master Services Agreement.'
      ].join('\n\n');
    }

    if (Buffer.byteLength(documentText,'utf8') > 100000)
      return reply({error:'Document too large'},400);



    const result = await legalQuery({
        organizationId:profile.organizationId,
        clientId:profile.clientId,
        subject:profile.userId,
        email:profile.userId
      }, `
      insert into ea_legal.agreements (
        organization_id,client_id,project_id,
        signer_subject,signer_email,
        document_type,document_version,
        document_text,document_hash,issued_by
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      returning id,document_hash,issued_at
    `, [
      profile.organizationId,
      profile.clientId,
      body.projectId,
      profile.userId,
      profile.userId,
      body.documentType,
      doc.version,
      documentText,
      hashAgreement(documentText),
      admin.user.email
    ]);

    const issued = result.rows[0];

    if (!issued) return reply({error:'Issuance not confirmed'},503);

    return reply({
      ok:true,
      agreement:issued,
      reviewPath:'/ea-storefront/agreement/'+issued.id
    },201);

  } catch {
    return reply({error:'Agreement issuance unavailable'},503);
  }
}
