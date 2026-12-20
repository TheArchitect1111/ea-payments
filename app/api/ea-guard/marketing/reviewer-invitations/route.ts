import { NextRequest, NextResponse } from 'next/server';
import { requireEACPAdminAction } from '@/lib/eacp-admin-access';
import { getEACPLaunch } from '@/lib/eacp-launch';
import { loadTrustedMarketingReviewers, validateEACPReleaseBinding } from '@/lib/eacp-marketing-review.mjs';
import { createMarketingReviewerInvitation } from '@/lib/eacp-marketing-reviewer-invitation.mjs';
import { factoryPreviewStoreFromEnvironment } from '@/lib/factory-synthetic-project-store-loader.mjs';
import { listFactoryPreviewOrganizationMappings } from '@/lib/factory-synthetic-project-access.mjs';
import { authSiteOrigin } from '@/lib/auth/site-origin';
import { sendAuthEmail } from '@/lib/ea-auth-email';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const access = await requireEACPAdminAction(request);
  if (!access.ok || !access.context) return NextResponse.json({ error: access.ok ? 'Preview EACP is unavailable.' : access.error }, { status: access.ok ? 503 : access.status });
  const launchId = new URL(request.url).searchParams.get('launchId') ?? '';
  if (!launchId || launchId.length > 160) return NextResponse.json({ error: 'A launch ID is required.' }, { status: 400 });
  const store = await factoryPreviewStoreFromEnvironment();
  try {
    const assignments = await store.listMarketingReviewAssignmentsForOwner(access.context, launchId);
    return NextResponse.json({ assignments });
  } catch {
    return NextResponse.json({ error: 'Only the persisted organization owner can inspect reviewer decisions.' }, { status: 403 });
  } finally { await store.close(); }
}

export async function POST(request: NextRequest) {
  const access = await requireEACPAdminAction(request);
  if (!access.ok || !access.context) return NextResponse.json({ error: access.ok ? 'Preview EACP is unavailable.' : access.error }, { status: access.ok ? 503 : access.status });
  let body: { launchId?: string; reviewerEmail?: string; expiresInHours?: number };
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid request.' }, { status: 400 }); }
  const reviewerEmail = String(body.reviewerEmail ?? '').trim().toLowerCase();
  const launchId = String(body.launchId ?? '').trim();
  const hours = body.expiresInHours ?? 2;
  if (!launchId || !/^\S+@\S+\.\S+$/.test(reviewerEmail) || !Number.isInteger(hours) || hours < 1 || hours > 24) {
    return NextResponse.json({ error: 'A launch, reviewer email, and 1–24 hour expiry are required.' }, { status: 400 });
  }
  let trusted;
  try { trusted = loadTrustedMarketingReviewers().find((item) => item.reviewerId === reviewerEmail); }
  catch { return NextResponse.json({ error: 'Independent public-key trust is not configured.' }, { status: 503 }); }
  if (!trusted) return NextResponse.json({ error: 'Reviewer email and key must already be owner-authorized in the public-key trust registry.' }, { status: 403 });
  const launch = await getEACPLaunch(launchId, access.context);
  if (!launch?.releaseBinding || validateEACPReleaseBinding(launch.releaseBinding).length) {
    return NextResponse.json({ error: 'This launch has no valid candidate-bound release binding.' }, { status: 409 });
  }
  if (launch.releaseBinding.preparedBy.trim().toLowerCase() === reviewerEmail) {
    return NextResponse.json({ error: 'The candidate preparer cannot review this assignment.' }, { status: 409 });
  }
  const mapping = listFactoryPreviewOrganizationMappings().find((item) => item.previewOrganizationId === access.context?.organizationId);
  if (!mapping) return NextResponse.json({ error: 'The selected Preview tenant has no persisted organization binding.' }, { status: 503 });
  const store = await factoryPreviewStoreFromEnvironment();
  const invitation = createMarketingReviewerInvitation(mapping.organizationId);
  const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
  try {
    await store.createMarketingReviewAssignment({
      assignmentId: invitation.assignmentId,
      sourceOrganizationId: mapping.organizationId,
      launchId,
      reviewerEmail,
      keyId: trusted.keyId,
      publicKeyFingerprint: trusted.publicKeyFingerprint,
      preparedBy: launch.releaseBinding.preparedBy.trim().toLowerCase(),
      candidate: {
        repository: launch.releaseBinding.repository,
        branch: launch.releaseBinding.branch,
        commitSha: launch.releaseBinding.commitSha,
        deploymentId: launch.releaseBinding.deploymentId,
        deploymentUrl: launch.releaseBinding.deploymentUrl,
      },
      evidence: { reviewPackage: launch.links.reviewPackage, deployment: launch.links.deployment },
      invitationHash: invitation.invitationHash,
      expiresAt,
    }, access.context);
  } catch (error) {
    await store.close();
    const status = typeof error === 'object' && error && 'status' in error ? Number(error.status) : 503;
    return NextResponse.json({ error: status === 403 ? 'Only the persisted organization owner can issue reviewer invitations.' : 'Could not create the reviewer assignment.' }, { status });
  }
  await store.close();
  const link = `${authSiteOrigin(request)}/review/marketing/enroll?invitation=${encodeURIComponent(invitation.invitationToken)}`;
  let emailOk = false;
  try {
    const email = await sendAuthEmail({
      to: reviewerEmail,
      subject: 'EA Guard candidate review invitation',
      title: 'Review a protected EA marketing candidate',
      bodyHtml: `<p>An owner assigned you a candidate-bound independent review. This invitation expires in ${hours} hour(s).</p><p><a href="${link}">Open your secure review invitation</a></p><p>The link can be used once and does not grant general administration access.</p>`,
      text: `Open your one-time EA Guard reviewer invitation: ${link}\nExpires: ${expiresAt}`,
    });
    emailOk = email.ok;
  } catch { emailOk = false; }
  if (!emailOk) {
    const cleanup = await factoryPreviewStoreFromEnvironment();
    try { await cleanup.revokeMarketingReviewAssignment(access.context, invitation.assignmentId); }
    finally { await cleanup.close(); }
    return NextResponse.json({ error: 'Invitation email failed; the pending assignment was revoked.' }, { status: 503 });
  }
  return NextResponse.json({ ok: true, assignmentId: invitation.assignmentId, expiresAt, reviewerEmail });
}

export async function DELETE(request: NextRequest) {
  const access = await requireEACPAdminAction(request);
  if (!access.ok || !access.context) return NextResponse.json({ error: access.ok ? 'Preview EACP is unavailable.' : access.error }, { status: access.ok ? 503 : access.status });
  const assignmentId = new URL(request.url).searchParams.get('assignmentId') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(assignmentId)) return NextResponse.json({ error: 'Invalid assignment ID.' }, { status: 400 });
  const store = await factoryPreviewStoreFromEnvironment();
  try { await store.revokeMarketingReviewAssignment(access.context, assignmentId); }
  catch { return NextResponse.json({ error: 'Only the organization owner can revoke an undecided assignment.' }, { status: 403 }); }
  finally { await store.close(); }
  return NextResponse.json({ ok: true, assignmentId, status: 'revoked' });
}
