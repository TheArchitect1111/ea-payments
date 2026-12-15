import { after } from 'next/server';
import { processWithRetries } from '@/lib/ea-storefront/process-order';
import { findOrganizationByPortalSlug } from '@/lib/organizations';
import { normalizeArtwork, renderOrder } from '@/lib/ea-storefront/render';
import { allowed } from '@/lib/ea-storefront/access';
import { NextRequest } from 'next/server';
import { createHash } from 'node:crypto';
import { requirePortalSessionFromRequest } from '@/lib/auth/resolve-portal-session';
import { resolveOfferingWorkflow } from '@/lib/ea-storefront/workflow';
import { legalQuery } from '@/lib/trust-engine/native-agreement-store';
import { findMembership } from '@/lib/memberships';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function reply(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

async function identity(req: NextRequest) {
  const session = await requirePortalSessionFromRequest(req, { realm: 'portal' });

  if (!session?.slug || !session.orgId || !session.sub || !session.email || session.role !== 'owner')
    return null;

  const org = await findOrganizationByPortalSlug(session.slug);
  if (org?.id !== session.orgId || org.status !== 'Active') return null;
  const member = await findMembership(session.email, session.orgId);

  if (!member || member.status !== 'active' || member.role !== 'owner') return null;

  return {
    organizationId: session.orgId,
    clientId: 'portal_' + session.slug,
    subject: session.sub,
    email: session.email,
  };
}

export async function POST(req: NextRequest) {
  if (process.env.VERCEL_ENV === 'production') return reply({ error: 'Not found' }, 404);

  if (req.headers.get('origin') !== req.nextUrl.origin) return reply({ error: 'Origin rejected' }, 403);

  try {
    const actor = await identity(req);

    if (!actor) return reply({ error: 'Sign in required' }, 401);

    const body = await req.json().catch(() => null);

    if (
      !body ||
      typeof body.slug !== 'string' ||
      typeof body.requestId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.requestId)
    )
      return reply({ error: 'Invalid request' }, 400);

    const workflow = resolveOfferingWorkflow(body.slug);

    if (!workflow || workflow.mode === 'instant') return reply({ error: 'Offering unavailable' }, 400);

    if (
      !Array.isArray(body.answers) ||
      body.answers.length !== workflow.requiredInputs.length ||
      body.answers.some((value: unknown) => typeof value !== 'string' || !value.trim() || value.length > 4000)
    )
      return reply({ error: 'Complete all required fields' }, 400);

    const inputs: Array<{
      label: string;
      value: string;
      authorized?: boolean;
      kind?: string;
      eventUrl?: string;
    }> = workflow.requiredInputs.map((label, index) => ({
      label,
      value: body.answers[index].trim(),
    }));

    if (!(await allowed(actor.organizationId, actor.clientId.slice(7), workflow.slug)))
      return reply({ error: 'Offering access required' }, 403);
    if (workflow.slug === 'websites') {
      const lines = inputs[1].value.split('\n');
      if (lines.length !== 5 || lines.some((s, i) => s.trim().length < (i < 2 ? 12 : 8)))
        return reply({ error: 'Complete each homepage answer with a descriptive phrase.' }, 400);
    }
    if (['invitations', 'celebration-kit', 'presentations'].includes(workflow.slug) && !body.artwork)
      return reply({ error: 'Add an authorized logo for this design.' }, 400);
    if (['headshots', 'media-kit', 'memory-book'].includes(workflow.slug) && !body.artwork)
      return reply({ error: 'An authorized photograph is required.' }, 400);
    if (
      workflow.slug === 'customer-acquisition' &&
      (!inputs[1].value.split('\n').some((x) => x.startsWith('https://')) ||
        !/(^|[^a-z])(facebook|instagram|linkedin|x)([^a-z]|$)/i.test(inputs[2].value))
    )
      return reply({ error: 'Include an HTTPS campaign link and a channel such as LinkedIn.' }, 400);
    if (body.artwork !== undefined) {
      if (body.authorized !== true || typeof body.artwork !== 'string')
        return reply({ error: 'Image permission required' }, 400);
      try {
        const value = await normalizeArtwork(body.artwork);
        const event = ['invitations', 'celebration-kit'].includes(workflow.slug);
        const logo = event || workflow.slug === 'presentations';
        if (
          event &&
          (typeof body.eventUrl !== 'string' ||
            !body.eventUrl.startsWith('https://') ||
            body.eventUrl.length > 200)
        )
          return reply({ error: 'Add a secure event link of at most 200 characters.' }, 400);
        inputs.push({
          label: 'Authorized image',
          value,
          authorized: true,
          kind: logo ? 'logo' : 'photo',
          ...(event ? { eventUrl: body.eventUrl } : {}),
        });
      } catch {
        return reply({ error: 'Use a smaller PNG or JPEG.' }, 400);
      }
    }
    const serialized = JSON.stringify(inputs);

    if (Buffer.byteLength(serialized, 'utf8') > 48000) return reply({ error: 'Submission too large' }, 400);

    try {
      await renderOrder(actor.organizationId, 'proj-syn-' + body.requestId, {
        id: body.requestId,
        offering: workflow.slug,
        inputs,
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : '';
      return reply(
        {
          error: [
            'Photo required',
            'A portrait of at least 480 by 600 pixels is required',
            'Resource unavailable',
            'Shorter display copy required',
            'Package too large',
          ].includes(reason)
            ? reason
            : 'Check your artwork, text length and supported characters.',
        },
        422,
      );
    }

    const hash = createHash('sha256')
      .update(JSON.stringify([workflow.slug, inputs]))
      .digest('hex');

    const saved = await legalQuery(
      actor,
      `
      insert into ea_storefront.work_orders (
        organization_id,client_id,subject,email,
        offering,engine,inputs,request_id,request_hash
      ) values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::uuid,$9)
      on conflict (organization_id,subject,request_id)
      do nothing
      returning id,offering,status,created_at,request_hash
    `,
      [
        actor.organizationId,
        actor.clientId,
        actor.subject,
        actor.email,
        workflow.slug,
        workflow.engine,
        serialized,
        body.requestId,
        hash,
      ],
    );

    const row =
      saved.rows[0] ||
      (
        await legalQuery(
          actor,
          `
        select id,offering,status,created_at,request_hash
        from ea_storefront.work_orders
        where organization_id=$1
          and subject=$2 and request_id=$3::uuid
      `,
          [actor.organizationId, actor.subject, body.requestId],
        )
      ).rows[0];

    if (!row) return reply({ error: 'Submission not verified' }, 503);

    if (row.request_hash !== hash) return reply({ error: 'Request conflict' }, 409);

    if (process.env.VERCEL_ENV === 'preview' && row.status !== 'dispatched')
      after(async () => {
        await processWithRetries(req, row.id);
      });
    return reply(
      {
        ok: true,
        order: {
          id: row.id,
          offering: row.offering,
          status: row.status,
          createdAt: row.created_at,
        },
        paymentTaken: false,
        fulfillmentStarted: false,
      },
      saved.rows.length ? 201 : 200,
    );
  } catch {
    return reply({ error: 'Order service unavailable' }, 503);
  }
}

export async function GET(req: NextRequest) {
  if (process.env.VERCEL_ENV === 'production') return reply({ error: 'Not found' }, 404);

  try {
    const actor = await identity(req);

    if (!actor) return reply({ error: 'Sign in required' }, 401);

    const result = await legalQuery(
      actor,
      `
      select id,offering,engine,status,created_at,
        dispatch_reference,dispatch_attempts,dispatched_at
      from ea_storefront.work_orders
      order by created_at desc
      limit 100
    `,
      [],
    );

    return reply({ orders: result.rows });
  } catch {
    return reply({ error: 'Order service unavailable' }, 503);
  }
}
