import { createHash } from 'node:crypto';

export const SIGNING_CONSENT =
  'I have reviewed this agreement, consent to electronic signing, and confirm that I am authorized to execute it.';

export type AgreementSnapshot = {
  id: string;
  organizationId: string;
  clientId: string;
  projectId: string;
  signerSubject: string;
  signerEmail: string;
  documentType: 'msa' | 'sow';
  documentVersion: string;
  documentText: string;
  documentHash: string;
};

export function hashAgreement(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function validateSignature(
  agreement: AgreementSnapshot,
  identity: {
    organizationId: string;
    clientId: string;
    subject: string;
    email: string;
  },
  request: {
    documentHash: string;
    signerName: string;
    consent: boolean;
  }
): boolean {
  return Boolean(
    agreement.organizationId &&
    agreement.clientId &&
    agreement.projectId &&
    agreement.documentText.trim() &&
    agreement.documentVersion &&
    agreement.organizationId === identity.organizationId &&
    agreement.clientId === identity.clientId &&
    agreement.signerSubject === identity.subject &&
    agreement.signerEmail.trim().toLowerCase() ===
      identity.email.trim().toLowerCase() &&
    hashAgreement(agreement.documentText) === agreement.documentHash &&
    request.documentHash === agreement.documentHash &&
    request.signerName.trim().length >= 2 &&
    request.consent === true
  );
}
