import type { NextRequest } from 'next/server';
import { EA_ADMIN_COOKIE, parseAdminSession } from '@/lib/ea-admin-auth';
import { loadTrustedMarketingReviewers } from '@/lib/eacp-marketing-review.mjs';
import { isFactoryPreviewEACPEnabled } from '@/lib/eacp-store';
import { resolveFactoryPreviewOrganizationId } from '@/lib/factory-synthetic-project-access.mjs';

export function requireMarketingReviewerContext(request: NextRequest) {
  if (!isFactoryPreviewEACPEnabled()) return null;
  const user = parseAdminSession(request.cookies.get(EA_ADMIN_COOKIE)?.value);
  if (!user || user.role.toLowerCase() !== 'marketing-reviewer' || !user.orgId) return null;
  try {
    if (!loadTrustedMarketingReviewers().some((reviewer) => reviewer.reviewerId === user.email.toLowerCase())) return null;
  } catch { return null; }
  try {
    return {
      sourceOrganizationId: user.orgId,
      context: {
        organizationId: resolveFactoryPreviewOrganizationId(user.orgId),
        actor: { email: user.email.toLowerCase() },
      },
    };
  } catch { return null; }
}
