import { proofCopies } from './proof';
import { renderOrder } from './render';
import { previewProjectIdForStorefrontOrder } from '../eacp-preview-project';
import { resolveFactoryPreviewOrganizationId } from '../factory-synthetic-project-access.mjs';
import { allowed } from '@/lib/ea-storefront/access';
import { NextRequest } from 'next/server';
import { requirePortalSessionFromRequest } from '@/lib/auth/resolve-portal-session';
import { findMembership } from '@/lib/memberships';
import { findOrganizationByPortalSlug } from '@/lib/organizations';
import { legalQuery } from '@/lib/trust-engine/native-agreement-store';
import { dispatchStorefrontFactoryOrder } from '@/lib/ea-storefront/factory-dispatch';

function reply(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function processOrder(req: NextRequest, orderId: string, preview = false) {
  if (process.env.VERCEL_ENV !== 'preview' || process.env.EA_FACTORY_PREVIEW_STORAGE !== '1')
    return reply({ error: 'Not found' }, 404);

  if (req.headers.get('origin') !== req.nextUrl.origin) return reply({ error: 'Origin rejected' }, 403);

  try {
    const session = await requirePortalSessionFromRequest(req, { realm: 'portal' });

    if (!session?.orgId || !session.sub || !session.email || !session.slug || session.role !== 'owner')
      return reply({ error: 'Unauthorized' }, 401);

    const member = await findMembership(session.email, session.orgId);
    const org = await findOrganizationByPortalSlug(session.slug);

    if (
      !org ||
      org.id !== session.orgId ||
      org.status !== 'Active' ||
      !member ||
      member.status !== 'active' ||
      member.role !== 'owner'
    )
      return reply({ error: 'Forbidden' }, 403);

    const body = { orderId };

    if (
      typeof body?.orderId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.orderId)
    )
      return reply({ error: 'Invalid order' }, 400);

    const identity = {
      organizationId: session.orgId,
      clientId: 'portal_' + session.slug,
      subject: session.sub,
      email: session.email,
    };

    const result = await legalQuery(
      identity,
      `
      select id,offering,engine,inputs,status,
        dispatch_attempts,dispatch_reference
      from ea_storefront.work_orders
      where id=$1::uuid
    `,
      [body.orderId],
    );

    const order = result.rows[0];

    if (!order) return reply({ error: 'Not found' }, 404);

    if (!(await allowed(session.orgId, session.slug, order.offering)))
      return reply({ error: 'Offering access required' }, 403);

    if (preview) {
      const projectId = previewProjectIdForStorefrontOrder(order.id);
      const tenant = resolveFactoryPreviewOrganizationId(session.orgId);
      const { files } = await renderOrder(tenant, projectId, order);
      return reply({
        ok: true,
        files: await proofCopies(files),
        status: order.status,
        attempts: order.dispatch_attempts,
        deliveryPath: '/factory-preview/delivery/' + encodeURIComponent(session.slug) + '/' + projectId,
      });
    }
    if (order.status === 'dispatched' && order.dispatch_reference)
      return reply({
        ok: true,
        projectId: order.dispatch_reference,
        replayed: true,
        fulfillmentComplete: false,
      });

    const claimed = await legalQuery(
      identity,
      `
      update ea_storefront.work_orders
      set status='dispatch_pending',
          dispatch_attempts=dispatch_attempts+1,
          dispatch_updated_at=now()
      where id=$1::uuid
        and dispatch_attempts < 5
        and (
          status in ('received','dispatch_failed')
          or (
            status='dispatch_pending'
            and dispatch_updated_at < now()-interval '10 minutes'
          )
        )
      returning id,dispatch_attempts
    `,
      [order.id],
    );

    if (!claimed.rows[0])
      return reply(
        {
          error: 'Dispatch already active or retry limit reached',
        },
        409,
      );

    try {
      const dispatch = await dispatchStorefrontFactoryOrder(
        {
          actor: { email: session.email, role: 'owner' },
          organizationId: session.orgId,
          membership: member,
        },
        session.slug,
        order,
      );

      const saved = await legalQuery(
        identity,
        `
        update ea_storefront.work_orders
        set status='dispatched',
            dispatch_reference=$2,
            dispatched_at=coalesce(dispatched_at,now()),
            dispatch_updated_at=now()
        where id=$1::uuid
          and status='dispatch_pending'
          and dispatch_attempts=$3
        returning id,dispatch_reference,status
      `,
        [order.id, dispatch.projectId, claimed.rows[0].dispatch_attempts],
      );

      if (saved.rows[0]?.dispatch_reference !== dispatch.projectId)
        throw new Error('Dispatch receipt not verified');

      return reply({
        ok: true,
        ...dispatch,
        status: 'project-created',
        engine: order.engine,
        productionAuthorized: false,
        fulfillmentComplete: false,
      });
    } catch {
      await legalQuery(
        identity,
        `
        update ea_storefront.work_orders
        set status='dispatch_failed',
            dispatch_updated_at=now()
        where id=$1::uuid
          and status='dispatch_pending'
          and dispatch_attempts=$2
      `,
        [order.id, claimed.rows[0].dispatch_attempts],
      );

      return reply(
        {
          error: 'Dispatch incomplete; request preserved for retry',
        },
        503,
      );
    }
  } catch {
    return reply({ error: 'Dispatch unavailable; request preserved' }, 503);
  }
}

export async function processWithRetries(req: NextRequest, id: string) {
  for (const delay of [0, 500, 2000, 4000, 8000]) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    const result = await processOrder(req, id);
    if (result.status !== 503) return result.status;
  }
  return 503;
}
