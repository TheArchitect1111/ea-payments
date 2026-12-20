import { NextRequest, NextResponse } from 'next/server';
import { requireMarketingReviewerContext } from '@/lib/eacp-marketing-reviewer-auth';
import { listMarketingReviewerAssignments } from '@/lib/eacp-marketing-reviewer-access';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const reviewer = requireMarketingReviewerContext(request);
  if (!reviewer) return NextResponse.json({ error: 'An enrolled, trusted marketing reviewer session is required.' }, { status: 403 });
  try {
    const assignments = await listMarketingReviewerAssignments(reviewer.context);
    return NextResponse.json({ assignments });
  } catch {
    return NextResponse.json({ error: 'Reviewer assignments are unavailable.' }, { status: 503 });
  }
}
