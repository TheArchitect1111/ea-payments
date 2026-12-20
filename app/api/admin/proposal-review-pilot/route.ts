import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireEACPAdminAction } from '@/lib/eacp-admin-access';
import { EACPStoreConflictError, readEACPStore, updateEACPStore } from '@/lib/eacp-store';
import { isClientFirstReleasePilot } from '@/lib/discovery/proposal-release-pilot';
import {
  ProposalPilotError, resolvePilotScope, listCurrentPilotRecords, describeFixture, applyPilotAction,
} from '@/lib/discovery/proposal-pilot-record.mjs';
import type { ProposalPilotRecord } from '@/lib/discovery/proposal-pilot-types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const respond = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
const check = z.object({
  buyerOpening: z.boolean(), sourceFidelity: z.boolean(), needSolutionTraceability: z.boolean(),
  credibleOutcomes: z.boolean(), commercialClarity: z.boolean(), mobileOrRequiredFormat: z.boolean(), formalExceptionAccepted:z.boolean().optional(),
}).strict();
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const binding = { id: z.string().regex(/^pilot-[a-z0-9-]{1,70}$/), artifactSha256: digest, proposalSha256: digest };
const commands = z.discriminatedUnion('action', [
  z.object({ action: z.literal('create'), scenario:z.enum(['handoff','qr','portal','automation','academy','amplifi','rfp']).optional() }).strict(),
  z.object({ action: z.literal('review'), ...binding, checks: check }).strict(),
  z.object({ action: z.literal('stage'), ...binding }).strict(),
]);

function enabled() {
  return process.env.EA_FACTORY_PREVIEW_STORAGE === '1' && isClientFirstReleasePilot({
    VERCEL_ENV: process.env.VERCEL_ENV, VERCEL_GIT_COMMIT_REF: process.env.VERCEL_GIT_COMMIT_REF,
  });
}

function errorResponse(error: unknown) {
  if (error instanceof ProposalPilotError) return respond({ error: error.code, deliveryEnabled: false }, error.status);
  if (error instanceof EACPStoreConflictError) return respond({ error: 'PILOT_STORE_CONFLICT_RELOAD', deliveryEnabled: false }, 409);
  return respond({ error: 'PILOT_EVIDENCE_UNAVAILABLE', deliveryEnabled: false }, 503);
}

export async function GET(req: NextRequest) {
  if (!enabled()) return respond({ error: 'PILOT_NOT_AVAILABLE' }, 404);
  try {
    const auth = await requireEACPAdminAction(req);
    if (!auth.ok) return respond({ error: auth.error }, auth.status);
    const scope = resolvePilotScope(auth.context, process.env);
    const state = await readEACPStore(auth.context);
    const rows = listCurrentPilotRecords(state.proposalReviewPilots ?? [], scope) as ProposalPilotRecord[];
    return respond({ records: rows.map(row => describeFixture(row, scope).view), deliveryEnabled: false });
  } catch (error) { return errorResponse(error); }
}

export async function POST(req: NextRequest) {
  if (!enabled()) return respond({ error: 'PILOT_NOT_AVAILABLE' }, 404);
  if (req.headers.get('origin') !== req.nextUrl.origin) return respond({ error: 'PILOT_SAME_ORIGIN_REQUIRED' }, 403);
  try {
    const auth = await requireEACPAdminAction(req);
    if (!auth.ok) return respond({ error: auth.error }, auth.status);
    const scope = resolvePilotScope(auth.context, process.env);
    const raw = await req.text();
    if (raw.length > 2048) return respond({ error: 'PILOT_COMMAND_TOO_LARGE' }, 413);
    let input: unknown;
    try { input = JSON.parse(raw); } catch { return respond({ error: 'PILOT_COMMAND_INVALID' }, 400); }
    const parsed = commands.safeParse(input);
    if (!parsed.success) return respond({ error: 'PILOT_COMMAND_INVALID' }, 400);

    const write: { expected?: ProposalPilotRecord } = {};
    await updateEACPStore(async state => {
      const current = state.proposalReviewPilots ?? [];
      const outcome = await applyPilotAction({ records: current, scope, request: parsed.data });
      write.expected = outcome.record;
      if (outcome.changed) state.proposalReviewPilots = [...current.filter(row => row.id !== outcome.record.id), outcome.record];
      else return false;
    }, auth.context);
    const expected = write.expected;
    if (!expected) return respond({ error: 'PILOT_WRITE_NOT_OBSERVED' }, 503);

    const latest = await readEACPStore(auth.context);
    const rows = listCurrentPilotRecords(latest.proposalReviewPilots ?? [], scope) as ProposalPilotRecord[];
    const stored = rows.find(row => row.id === expected.id);
    if (!stored || stored.artifactSha256 !== expected.artifactSha256 || stored.proposalSha256 !== expected.proposalSha256 ||
        (expected.review && stored.review?.id !== expected.review.id) ||
        (expected.receipt && stored.receipt?.id !== expected.receipt.id)) {
      return respond({ error: 'PILOT_READBACK_NOT_VERIFIED', deliveryEnabled: false }, 503);
    }
    return respond({ record: describeFixture(stored, scope).view, deliveryEnabled: false });
  } catch (error) { return errorResponse(error); }
}
