import { NextRequest, NextResponse } from 'next/server';
import { decideEACPApproval, type EACPApprovalDecision } from '@/lib/eacp-launch';
import { EACPPersistenceConfigurationError, EACPPreviewContextRequiredError, EACPStoreConflictError } from '@/lib/eacp-store';
import { requireEACPAdminAction } from '@/lib/eacp-admin-access';
import { EACPMarketingReviewError } from '@/lib/eacp-marketing-review.mjs';
import { factoryPreviewStoreFromEnvironment } from '@/lib/factory-synthetic-project-store-loader.mjs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const DECISIONS = new Set<EACPApprovalDecision>(['approved', 'rejected', 'revision-requested']);

type PageProps = {
  params: Promise<{ id: string }>;
};

export async function POST(request: NextRequest, { params }: PageProps) {
  const auth = await requireEACPAdminAction(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { id } = await params;
  const body = await request.json().catch(() => null) as {
    decision?: EACPApprovalDecision;
    reviewerName?: string;
    comments?: string;
    independentReview?: unknown;
    marketingReviewAssignmentId?: string;
  } | null;

  if (!body?.decision || !DECISIONS.has(body.decision)) {
    return NextResponse.json({ error: 'Choose Approve, Reject, or Request Revision.' }, { status: 400 });
  }

  const reviewerName = body.reviewerName?.trim() || 'EA Reviewer';
  const comments = body.comments?.trim() || '';
  let independentReview = body.independentReview;
  if (body.marketingReviewAssignmentId) {
    if (body.decision !== 'approved' || body.independentReview || !/^[0-9a-f-]{36}$/i.test(body.marketingReviewAssignmentId)) {
      return NextResponse.json({ error: 'Use one verified reviewer assignment only when approving this launch.' }, { status: 400 });
    }
    let store: Awaited<ReturnType<typeof factoryPreviewStoreFromEnvironment>> | undefined;
    try {
      store = await factoryPreviewStoreFromEnvironment();
      const rows = await store.listMarketingReviewAssignmentsForOwner(auth.context, id);
      const assignment = rows.find((row: { assignment_id: string; status: string; decision_json: unknown }) => row.assignment_id === body.marketingReviewAssignmentId && row.status === 'decided' && row.decision_json);
      if (!assignment) return NextResponse.json({ error: 'No verified signed decision is available for this launch and assignment.' }, { status: 409 });
      independentReview = assignment.decision_json;
    } catch {
      return NextResponse.json({ error: 'Owner access to the reviewer decision could not be verified.' }, { status: 403 });
    } finally { await store?.close(); }
  }
  let launch;
  try {
    launch = await decideEACPApproval(id, body.decision, reviewerName, comments, auth.context, {
      actorEmail: auth.actorEmail,
      independentReview,
    });
  } catch (error) {
    if (error instanceof EACPStoreConflictError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    if (error instanceof EACPPersistenceConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    if (error instanceof EACPPreviewContextRequiredError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof EACPMarketingReviewError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    throw error;
  }

  if (!launch) {
    return NextResponse.json({ error: 'Launch not found.' }, { status: 404 });
  }

  return NextResponse.json({ launch });
}
