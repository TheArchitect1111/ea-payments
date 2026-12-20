import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireEACPAdminAction } from '@/lib/eacp-admin-access';
import { EACPStoreConflictError, readEACPStore, updateEACPStore } from '@/lib/eacp-store';
import {
  PublisherRehearsalError, publisherRehearsalEnabled, resolvePublisherScope,
  persistPublisherRehearsal, visiblePublisherRehearsals,
} from '@/lib/discovery/publisher-rehearsal.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const response = (data: Record<string, unknown>, status=200) =>
  NextResponse.json({...data,deliveryEnabled:false},{status,headers:{'Cache-Control':'private, no-store'}});
const binding = {
  id: z.string().regex(/^publisher-[a-z0-9-]{1,72}$/),
  channel: z.enum(['admin','ctp']),
  artifactSha256: z.string().regex(/^[a-f0-9]{64}$/),
  proposalSha256: z.string().regex(/^[a-f0-9]{64}$/),
};
const commands=z.discriminatedUnion('action',[
  z.object({action:z.literal('prepare'),channel:binding.channel}).strict(),
  z.object({action:z.literal('review'),...binding,checks:z.object({
    buyerOpening:z.boolean(),sourceFidelity:z.boolean(),needSolutionTraceability:z.boolean(),
    credibleOutcomes:z.boolean(),commercialClarity:z.boolean(),mobileOrRequiredFormat:z.boolean(),
  }).strict()}).strict(),
  z.object({action:z.literal('stage'),...binding}).strict(),
]);

function unavailable(req: NextRequest) {
  return !publisherRehearsalEnabled(process.env) || req.nextUrl.origin !== 'https://'+process.env.VERCEL_URL;
}

function failure(error: unknown) {
  if (error instanceof PublisherRehearsalError) return response({error:error.code},error.status);
  if (error instanceof EACPStoreConflictError) return response({error:'PUBLISHER_PILOT_STORE_CONFLICT_RELOAD'},409);
  return response({error:'PUBLISHER_PILOT_EVIDENCE_UNAVAILABLE'},503);
}

export async function GET(req: NextRequest) {
  if (unavailable(req)) return response({error:'PUBLISHER_PILOT_NOT_AVAILABLE'},404);
  try {
    const auth=await requireEACPAdminAction(req);
    if (!auth.ok) return response({error:auth.error},auth.status);
    const scope=resolvePublisherScope(auth.context,process.env);
    const records=visiblePublisherRehearsals(await readEACPStore(auth.context),scope);
    return response({records});
  } catch(error) { return failure(error); }
}

export async function POST(req: NextRequest) {
  if (unavailable(req)) return response({error:'PUBLISHER_PILOT_NOT_AVAILABLE'},404);
  if (req.headers.get('origin')!==req.nextUrl.origin) return response({error:'PUBLISHER_PILOT_SAME_ORIGIN_REQUIRED'},403);
  try {
    const auth=await requireEACPAdminAction(req);
    if (!auth.ok) return response({error:auth.error},auth.status);
    const scope=resolvePublisherScope(auth.context,process.env);
    const raw=await req.text();
    if (raw.length>2048) return response({error:'PUBLISHER_PILOT_COMMAND_TOO_LARGE'},413);
    let value: unknown;
    try { value=JSON.parse(raw); } catch { return response({error:'PUBLISHER_PILOT_COMMAND_INVALID'},400); }
    const parsed=commands.safeParse(value);
    if (!parsed.success) return response({error:'PUBLISHER_PILOT_COMMAND_INVALID'},400);
    const record=await persistPublisherRehearsal({
      scope,input:parsed.data,
      update:(mutator: Parameters<typeof updateEACPStore>[0])=>updateEACPStore(mutator,auth.context),
      read:()=>readEACPStore(auth.context),
    });
    return response({record});
  } catch(error) { return failure(error); }
}
