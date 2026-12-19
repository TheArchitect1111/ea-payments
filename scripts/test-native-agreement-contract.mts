import assert from 'node:assert/strict';
import {
  hashAgreement,
  validateSignature
} from '../lib/trust-engine/native-agreement-contract';

const text = 'Synthetic agreement for acceptance testing only.';

const agreement = {
  id: 'test-agreement',
  organizationId: 'alpha',
  clientId: 'portal_alpha',
  projectId: 'project-alpha',
  signerSubject: 'alpha-owner',
  signerEmail: 'alpha@example.test',
  documentType: 'msa' as const,
  documentVersion: '1.0',
  documentText: text,
  documentHash: hashAgreement(text)
};

const identity = {
  organizationId: 'alpha',
  clientId: 'portal_alpha',
  subject: 'alpha-owner',
  email: 'alpha@example.test'
};

const request = {
  documentHash: agreement.documentHash,
  signerName: 'Synthetic Signer',
  consent: true
};

assert.equal(validateSignature(agreement, identity, request), true);

assert.equal(validateSignature(agreement, {
  ...identity, organizationId: 'beta'
}, request), false);

assert.equal(validateSignature(agreement, {
  ...identity, clientId: 'portal_beta'
}, request), false);

assert.equal(validateSignature(agreement, {
  ...identity, subject: 'different-signer'
}, request), false);

assert.equal(validateSignature(agreement, {
  ...identity, email: 'other@example.test'
}, request), false);

assert.equal(validateSignature({
  ...agreement, documentText: 'Altered agreement'
}, identity, request), false);

assert.equal(validateSignature(agreement, identity, {
  ...request, documentHash: 'invalid'
}), false);

assert.equal(validateSignature(agreement, identity, {
  ...request, consent: false
}), false);

assert.equal(validateSignature(agreement, identity, {
  ...request, signerName: ''
}), false);

console.log('PASS: 9 native agreement validation assertions');
