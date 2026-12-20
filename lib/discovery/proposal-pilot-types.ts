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

export type ProposalPublisherRehearsalRecord = Omit<ProposalPilotRecord, 'authorId' | 'scenario' | 'receipt'> & {
  preparerId: string;
  reviewerId: string;
  channel: 'admin' | 'ctp';
  receipt?: {
    id: string;
    mode: 'STAGED_NO_DELIVERY';
    deliveryEnabled: false;
    organizationId: string;
    commit: string;
    host: string;
    channel: 'admin' | 'ctp';
    proposalId: string;
    revision: string;
    artifactSha256: string;
    proposalSha256: string;
    reviewId: string;
    envelopeBase64: string;
  };
};
