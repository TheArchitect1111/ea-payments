export type ProposalPilotRecord = {
  id: string;
  organizationId: string;
  authorId: string;
  commit: string;
  host: string;
  scenario?: string;
  revision: string;
  proposalSha256: string;
  artifactSha256: string;
  review?: {
    id: string;
    reviewerId: string;
    reviewedAt: string;
    policyId: string;
    proposalId: string;
    revision: string;
    decision: 'pass';
    formalExceptionAccepted?: boolean;
    checks: Record<string, boolean>;
    proposalSha256: string;
    artifactSha256: string;
  };
  receipt?: {
    id: string;
    mode: 'STAGED_NO_DELIVERY';
    recordedAt: string;
    reviewId: string;
    artifactSha256: string;
    proposalSha256: string;
  };
};
