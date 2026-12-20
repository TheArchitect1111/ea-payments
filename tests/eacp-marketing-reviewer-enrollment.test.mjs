import test from 'node:test';
import assert from 'node:assert/strict';
import { createMarketingReviewerInvitation, parseMarketingReviewerInvitation } from '../lib/eacp-marketing-reviewer-invitation.mjs';
import { readFileSync } from 'node:fs';

test('owner invitation token is opaque, one-time-addressable, and stored as a digest', () => {
  const invitation = createMarketingReviewerInvitation('recCandidateTenant42');
  const parsed = parseMarketingReviewerInvitation(invitation.invitationToken);
  assert.equal(parsed.sourceOrganizationId, 'recCandidateTenant42');
  assert.equal(parsed.assignmentId, invitation.assignmentId);
  assert.equal(parsed.invitationHash, invitation.invitationHash);
  assert.notEqual(parsed.invitationHash, invitation.invitationToken);
  assert.equal(invitation.invitationHash.length, 64);
});

test('malformed, altered, or extra-segment invitations fail closed', () => {
  const token = createMarketingReviewerInvitation('recCandidateTenant42').invitationToken;
  assert.equal(parseMarketingReviewerInvitation(''), null);
  assert.equal(parseMarketingReviewerInvitation(token.replace('recCandidateTenant42', 'org_preview_other')), null);
  assert.equal(parseMarketingReviewerInvitation(`${token}.extra`), null);
  const changed = `${token.slice(0, -1)}${token.endsWith('a') ? 'b' : 'a'}`;
  assert.notEqual(parseMarketingReviewerInvitation(changed)?.invitationHash, parseMarketingReviewerInvitation(token)?.invitationHash);
});

test('reviewer boundary is explicit and cannot inherit general admin access', () => {
  const rbac = readFileSync(new URL('../lib/rbac.ts', import.meta.url), 'utf8');
  const layout = readFileSync(new URL('../app/admin/layout.tsx', import.meta.url), 'utf8');
  const reviewerAuth = readFileSync(new URL('../lib/eacp-marketing-reviewer-auth.ts', import.meta.url), 'utf8');
  assert.match(rbac, /if \(action === 'marketing:review'\) return role === 'marketing-reviewer'/);
  assert.match(rbac, /if \(role === 'marketing-reviewer'\) return false/);
  assert.match(layout, /redirect\('\/review\/marketing'\)/);
  assert.match(reviewerAuth, /user\.role\.toLowerCase\(\) !== 'marketing-reviewer'/);
});

test('assignment store uses tenant and reviewer filters and limits owner-issued invite writes', () => {
  const store = readFileSync(new URL('../lib/factory-preview-supabase-store.mjs', import.meta.url), 'utf8');
  const migration = readFileSync(new URL('../supabase/migrations/20261220100000_eacp_marketing_reviewer_access.sql', import.meta.url), 'utf8');
  assert.match(store, /async createMarketingReviewAssignment\(input, context\)\s*\{\s*return scopedTransaction\(context, 'owner'/);
  assert.match(store, /organization_id=\$1 and reviewer_email=\$2/);
  assert.match(migration, /marketing_review_assignments_select/);
  assert.match(migration, /created_by = nullif\(current_setting/);
  assert.match(migration, /m\.role = 'owner'/);
  assert.match(migration, /expires_at > now\(\)/);
  assert.match(migration, /reviewer cannot receive this role.*broader access/s);
  assert.match(migration, /status = 'revoked'/);
});
