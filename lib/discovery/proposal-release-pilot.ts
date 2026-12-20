/**
 * Hold legacy public proposal paths only on the isolated acceptance branches.
 * The current sender is not bound to an independently approved immutable artifact.
 * This pilot is a denial, not an alternative approval route or a production switch.
 */
export function isClientFirstReleasePilot(environment: NodeJS.ProcessEnv | {
  VERCEL_ENV?: string;
  VERCEL_GIT_COMMIT_REF?: string;
}) {
  return environment.VERCEL_ENV === 'preview'
    && ['ea/client-first-proposal-discovery-20261220','ea/issue-32-narrative','ea/proposal-publisher-intent-c05-20261220'].includes(environment.VERCEL_GIT_COMMIT_REF ?? '');
}

export const CLIENT_FIRST_PROPOSAL_REVIEW_REQUIRED = 'CLIENT_FIRST_PROPOSAL_REVIEW_REQUIRED' as const;
