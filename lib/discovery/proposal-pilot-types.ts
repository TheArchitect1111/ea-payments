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
  closeTestOrder?: CloseTestOrder;
  closeOrderDraft?: CloseOrderDraft;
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

/** Test-only reconciliation extension. No authority to create or activate a commercial order. */
export type CloseTestBinding = {tenantId:string;proposalId:string;recordId:string;revisionSha256:string;stage:'deposit'|'final';sessionId:string;paymentIntent:string;amountCents:number;currency:'usd'};
export type CloseTestOrder = {factoryLaunchId?:string;bindingStartedAt?:number;verifiedEventId?:string;environment:'test';status:'APPROVED_IMMUTABLE';revoked:boolean;tenantId:string;proposalId:string;proposalSha256:string;agreementReceiptId:string;testAccountId:string;recordId:string;totalCents:number;depositCents:number;currency:'usd';sessions:Partial<Record<'deposit'|'final',string>>;receipts?:Partial<Record<'deposit'|'final',CloseTestBinding & {binding:CloseTestBinding;id:string;status:'SETTLEMENT_RECORDED';revoked:boolean}>>;handoff?:{id:string;status:'HELD_NO_FACTORY_WRITE';tenantId:string;proposalId:string;revisionSha256:string;settlementReceiptId:string;fulfillmentAuthorized:false}|null};

export type CloseOrderTerms = {environment:'test';tenantId:string;proposalId:string;proposalSha256:string;artifactSha256:string;publisherReceiptId:string;testAccountId:string;recordId:string;totalCents:number;depositCents:number;currency:'usd';commit:string;host:string;agreementKind:'SYNTHETIC_REHEARSAL_ONLY'};
export type CloseOrderDraft = {terms:CloseOrderTerms;termsSha256:string;preparedBy:string;approval?:{id:string;reviewerId:string;termsSha256:string;agreementKind:'SYNTHETIC_REHEARSAL_ONLY'}};
