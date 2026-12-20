import { NextRequest, NextResponse } from 'next/server';
import { requireMarketingReviewerContext } from '@/lib/eacp-marketing-reviewer-auth';
import { submitMarketingReviewerDecision } from '@/lib/eacp-marketing-reviewer-access';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest, { params }: { params: Promise<{ assignmentId: string }> }) {
  const reviewer = requireMarketingReviewerContext(request);
  if (!reviewer) return NextResponse.json({ error: 'An enrolled, trusted marketing reviewer session is required.' }, { status: 403 });
  const { assignmentId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(assignmentId)) return NextResponse.json({ error: 'Invalid assignment ID.' }, { status: 400 });
  const declaredLength = Number(request.headers.get('content-length') ?? '0');
  if (declaredLength > 32_768) return NextResponse.json({ error: 'Signed decision exceeds the 32 KiB limit.' }, { status: 413 });
  let body: { attestation?: unknown };
  try {
    const raw = await request.text();
    if (raw.length > 32_768) return NextResponse.json({ error: 'Signed decision exceeds the 32 KiB limit.' }, { status: 413 });
    body = JSON.parse(raw);
  } catch { return NextResponse.json({ error: 'Invalid signed decision.' }, { status: 400 }); }
  try {
    const result = await submitMarketingReviewerDecision(reviewer.context, assignmentId, body.attestation);
    return NextResponse.json({ ok: true, decision: result });
  } catch (error) {
    const status = typeof error === 'object' && error && 'status' in error ? Number(error.status) : 403;
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Signed decision was rejected.' }, { status });
  }
}
