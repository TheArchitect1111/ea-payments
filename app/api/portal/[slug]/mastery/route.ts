import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireSameOrigin } from '@/lib/bricks/access';
import { authorizeMastery, masteryStore } from '@/lib/bricks/mastery/server';
import { masteryView, masteryEnroll, masteryAnswer } from '@/lib/bricks/mastery/pilot.mjs';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
const requestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('enroll') }).strict(),
  z.object({ action: z.literal('answer'), eventId: id, questionId: id, choiceId: id,
    confidence: z.enum(['low','medium','high']), expectedVersion: z.number().int().min(0).max(10000) }).strict()
]);
type Context = { params: Promise<{slug: string}> };
const reply = (value: unknown, status = 200) => Response.json(value, {status,headers:{'Cache-Control':'no-store'}});
function failure(error: unknown) {
  const message = error instanceof Error ? error.message : '';
  if (/Version conflict|Concurrent update|Question not active|Event replay conflict/.test(message))
    return reply({error:'Progress changed or a save is uncertain. Retry the same answer or refresh.'},409);
  if (/Choice not allowed|Invalid version|Invalid event|Invalid question|Confidence required/.test(message))
    return reply({error:'Invalid learning response.'},400);
  return reply({error:'Learning storage is unavailable. Your progress has not been confirmed.'},503);
}
export async function GET(req: NextRequest, context: Context) {
  try {
    const {slug} = await context.params;
    const auth = await authorizeMastery(req,slug);
    if (!auth.ok) return auth.response;
    return reply(await masteryView(masteryStore(),auth.scope));
  } catch (error) { return failure(error); }
}
export async function POST(req: NextRequest, context: Context) {
  try { requireSameOrigin(req); } catch { return reply({error:'Request origin denied.'},403); }
  try {
    const {slug} = await context.params;
    const auth = await authorizeMastery(req,slug);
    if (!auth.ok) return auth.response;
    const raw = await req.text();
    if (raw.length > 4096) return reply({error:'Request too large.'},413);
    let parsed: unknown; try { parsed=JSON.parse(raw); } catch { return reply({error:'Invalid JSON.'},400); }
    const input = requestSchema.safeParse(parsed);
    if (!input.success) return reply({error:'Invalid learning request.'},400);
    const store = masteryStore();
    if (input.data.action === 'enroll') return reply(await masteryEnroll(store,auth.scope));
    return reply(await masteryAnswer(store,auth.scope,input.data));
  } catch (error) { return failure(error); }
}
