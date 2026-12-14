import { NextRequest } from 'next/server';
import { getEsignaturesTemplateConfig } from '@/lib/esignatures-config';
import { fireEsignWebhook } from '@/lib/make-webhooks';
import { getLegalAuditHistory } from '@/lib/trust-engine/audit';
import { getClientLegalProfile } from '@/lib/trust-engine/client-store';
import {
  normalizeEsignWebhookPayload,
  verifyEsignWebhookAuthenticity,
} from '@/lib/trust-engine/esign-webhook-adapter';
import {
  recordMsaSent,
  recordSowGenerated,
} from '@/lib/trust-engine/governance';

export const dynamic = 'force-dynamic';

/** Receives eSignatures.io callbacks and forwards to the Make contract-signed scenario. */
export async function GET() {
  const cfg = getEsignaturesTemplateConfig();
  return Response.json({
    ok: true,
    route: '/api/webhooks/esignatures',
    methods: ['POST'],
    message: 'eSignatures callback route is live. POST signed payloads here (apex host only — not www).',
    callbackUrl: cfg.callbackUrl,
    templatesReady: cfg.templatesReady,
    missing: cfg.missing,
    makeEsignWebhookConfigured: cfg.makeEsignWebhookConfigured,
    contractDeliveryMode: cfg.contractDeliveryMode,
  });
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return new Response('Invalid JSON.', { status: 400 });
  }

  const auth = verifyEsignWebhookAuthenticity({ headers: req.headers, rawBody });
  if (!auth.ok) {
    console.error('[esignatures] webhook authenticity failed:', auth.reason);
    return Response.json({ received: false, error: auth.reason }, { status: 401 });
  }

  const cfg = getEsignaturesTemplateConfig();
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return Response.json({ received: false, error: 'Invalid payload' }, { status: 400 });
  }
  if (!cfg.templatesReady) {
    return Response.json({ received: false, error: 'Signature templates not configured' }, { status: 503 });
  }
  const normalized = normalizeEsignWebhookPayload(body, {
    msaTemplateId: cfg.msaTemplateId,
    sowTemplateId: cfg.sowTemplateId,
  });

  if (!normalized.valid || !normalized.kind) {
    console.warn('[esignatures] incomplete payload — not marking signed', {
      reason: normalized.reason,
      status: normalized.status,
      templateId: normalized.templateId,
      clientId: normalized.clientId,
    });
    return Response.json({
      received: true,
      trustEngine: { applied: false, reason: normalized.reason },
    });
  }

  if (!normalized.templateId || ![cfg.msaTemplateId, cfg.sowTemplateId].includes(normalized.templateId)) {
    return Response.json({ received: false, error: 'Unknown template' }, { status: 400 });
  }
  try {
    const clientId = normalized.clientId!;
    const organizationId = normalized.organizationId!;
    const profile = await getClientLegalProfile(clientId);
    if (!profile || profile.organizationId !== organizationId || !profile.acceptanceHistory.length) {
      return Response.json({ received: false, error: 'Unknown agreement recipient' }, { status: 404 });
    }
    // A template callback is not sufficient proof of execution of a particular agreement.
    // Until a provider agreement ID is bound to an issued immutable document and authorized signer,
    // do not apply signed events or forward them to downstream automation.
    if (normalized.kind.endsWith('.signed')) {
      return Response.json({ received: false, error: 'Agreement execution binding unavailable' }, { status: 503 });
    }
    const audit = await getLegalAuditHistory({ clientId, organizationId, limit: 100 });
    const expected = normalized.kind === 'msa.sent' ? 'msa_sent' : 'sow_generated';
    if (audit.some(event => event.organizationId === organizationId && event.type === expected)) {
      return Response.json({ received: true, trustEngine: { applied: false, duplicate: true } });
    }
    if ((normalized.kind === 'msa.sent' && profile.msaStatus === 'signed') ||
        (normalized.kind === 'sow.sent' && profile.sowStatus === 'signed')) {
      return Response.json({ received: true, trustEngine: { applied: false, reason: 'Already signed' } });
    }
    switch (normalized.kind) {
      case 'msa.sent':
        await recordMsaSent(clientId, organizationId);
        break;
      case 'sow.sent':
        await recordSowGenerated(clientId, organizationId);
        break;
      default:
        break;
    }
  } catch (err) {
    console.error('[esignatures] trust engine apply failed');
    return Response.json({ received: false, trustEngine: { applied: false } }, { status: 503 });
  }

  await fireEsignWebhook({
    ...body,
    event: 'esignatures.callback',
    receivedAt: new Date().toISOString(),
    esignaturesCallbackUrl: cfg.callbackUrl,
    esignaturesMsaTemplateId: cfg.msaTemplateId,
    esignaturesSowTemplateId: cfg.sowTemplateId,
  });

  return Response.json({
    received: true,
    trustEngine: { applied: true, kind: normalized.kind },
  });
}
