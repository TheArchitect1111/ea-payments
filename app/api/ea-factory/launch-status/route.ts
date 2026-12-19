import { NextRequest, NextResponse } from 'next/server';
import { listEACPLaunches, statusLabel } from '@/lib/eacp-launch';
import { EACPPersistenceConfigurationError, EACPPreviewContextRequiredError, isFactoryPreviewEACPEnabled } from '@/lib/eacp-store';
import { requireEACPAdminAction } from '@/lib/eacp-admin-access';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  let context;
  if (isFactoryPreviewEACPEnabled()) {
    const auth = await requireEACPAdminAction(request);
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    context = auth.context;
  }
  let launches;
  try {
    launches = await listEACPLaunches(context);
  } catch (error) {
    if (error instanceof EACPPreviewContextRequiredError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof EACPPersistenceConfigurationError) return NextResponse.json({ error: error.message }, { status: 503 });
    throw error;
  }
  const active = launches.find((launch) => !['archived', 'deployed', 'rejected'].includes(launch.status));

  if (!active) {
    return NextResponse.json({ active: null });
  }

  const messageByStatus: Record<string, string> = {
    'under-review': 'Approval needed.',
    'revision-requested': 'Revision requested.',
    approved: 'Approved.',
    building: 'Build in progress.',
    'build-failed': 'Build failed.',
    'ready-for-deployment': 'Build package ready.',
    deployed: 'Deployment complete.',
    generated: 'Package ready.',
    draft: 'Draft launch ready.',
  };

  return NextResponse.json({
    active: {
      launchId: active.id,
      client: active.client,
      status: active.status,
      statusLabel: statusLabel(active.status),
      message: messageByStatus[active.status] ?? 'Package ready.',
      links: active.links,
      updatedAt: active.updatedAt,
    },
  });
}
