import { NextRequest, NextResponse } from 'next/server';
import {
  createEACPLaunch,
  friendlyLaunchCorrection,
  listEACPLaunches,
  parseEACPCommand,
  validateEACPLaunchInput,
  type EACPLaunchInput,
} from '@/lib/eacp-launch';
import { EACPPersistenceConfigurationError, EACPPreviewContextRequiredError, EACPStoreConflictError } from '@/lib/eacp-store';
import { requireEACPAdminAction } from '@/lib/eacp-admin-access';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type LaunchRequest = Partial<EACPLaunchInput> & {
  command?: string;
};

export async function GET(request: NextRequest) {
  const auth = await requireEACPAdminAction(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    return NextResponse.json({ launches: await listEACPLaunches(auth.context) });
  } catch (error) {
    if (error instanceof EACPPreviewContextRequiredError) return NextResponse.json({ error: error.message }, { status: 403 });
    if (error instanceof EACPPersistenceConfigurationError) return NextResponse.json({ error: error.message }, { status: 503 });
    throw error;
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireEACPAdminAction(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  let body: LaunchRequest;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const commandInput = body.command ? parseEACPCommand(body.command) : {};
  const input: Partial<EACPLaunchInput> = {
    ...commandInput,
    client: body.client ?? commandInput.client,
    goal: body.goal ?? commandInput.goal,
    deliverable: body.deliverable ?? commandInput.deliverable,
    industry: body.industry ?? commandInput.industry,
    notes: body.notes ?? commandInput.notes,
  };

  const missing = validateEACPLaunchInput(input);
  if (missing.length > 0) {
    return NextResponse.json(
      {
        error: 'Missing required EACP launch fields.',
        missing,
        correction: friendlyLaunchCorrection(missing),
        expected: { client: '', goal: '', deliverable: '', industry: '', notes: '' },
      },
      { status: 400 },
    );
  }

  let launch;
  try {
    launch = await createEACPLaunch(input as EACPLaunchInput, auth.context);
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
    throw error;
  }

  return NextResponse.json({
    message: 'EACP launch package ready.',
    launch,
    guide: {
      message: 'Project package ready.',
      actions: launch.links,
    },
  });
}
