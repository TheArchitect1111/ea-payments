import { NextRequest, NextResponse } from 'next/server';
import { requireEACPAdminAction } from '@/lib/eacp-admin-access';
import { EACPPersistenceConfigurationError, EACPPreviewContextRequiredError } from '@/lib/eacp-store';
import { listEACPMarketingReviewers, registerEACPMarketingReviewer } from '@/lib/eacp-marketing-review-store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const auth = await requireEACPAdminAction(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  try {
    return NextResponse.json({ reviewers: await listEACPMarketingReviewers(auth.context) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireEACPAdminAction(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!auth.actorEmail) return NextResponse.json({ error: 'Authenticated reviewer identity is unavailable.' }, { status: 403 });

  const body = await request.json().catch(() => null) as { keyId?: unknown } | null;
  if (!body || typeof body.keyId !== 'string') {
    return NextResponse.json({ error: 'A trusted reviewer key ID is required.' }, { status: 400 });
  }

  try {
    const reviewer = await registerEACPMarketingReviewer(auth.actorEmail, body.keyId, auth.context);
    return NextResponse.json({ reviewer }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

function errorResponse(error: unknown) {
  if (error instanceof EACPPersistenceConfigurationError) return NextResponse.json({ error: error.message }, { status: 503 });
  if (error instanceof EACPPreviewContextRequiredError) return NextResponse.json({ error: error.message }, { status: error.status });
  if (error instanceof Error && 'status' in error && typeof error.status === 'number' && 'code' in error) {
    const status = error.status;
    const code = String(error.code);
    return NextResponse.json({ error: status >= 500 ? 'Marketing reviewer registration is unavailable.' : error.message, code }, { status });
  }
  throw error;
}
