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

  let body: LaunchRequest | null;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  if (body.command !== undefined && typeof body.command !== 'string') {
    return NextResponse.json({ error: 'EACP command must be text.' }, { status: 400 });
  }
  for (const field of ['client', 'goal', 'deliverable', 'industry', 'notes'] as const) {
    if (body[field] !== undefined && typeof body[field] !== 'string') {
      return NextResponse.json({ error: `EACP ${field} must be text.` }, { status: 400 });
    }
  }
  if (body.releaseBinding !== undefined && (!body.releaseBinding || typeof body.releaseBinding !== 'object' || Array.isArray(body.releaseBinding))) {
    return NextResponse.json({ error: 'Candidate release binding must be an object.' }, { status: 400 });
  }

  const commandInput = body.command ? parseEACPCommand(body.command) : {};
  const input: Partial<EACPLaunchInput> = {
    ...commandInput,
    client: body.client ?? commandInput.client,
    goal: body.goal ?? commandInput.goal,
    deliverable: body.deliverable ?? commandInput.deliverable,
    industry: body.industry ?? commandInput.industry,
    notes: body.notes ?? commandInput.notes,
    releaseBinding: body.releaseBinding,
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

  if (input.releaseBinding && !auth.actorEmail) {
    return NextResponse.json({ error: 'An authenticated administrator identity is required for candidate-bound EACP records.' }, { status: 403 });
  }

  let launch;
  try {
    launch = await createEACPLaunch(input as EACPLaunchInput, auth.context, auth.actorEmail);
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
    if (error instanceof TypeError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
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
