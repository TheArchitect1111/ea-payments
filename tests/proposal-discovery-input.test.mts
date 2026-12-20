import assert from 'node:assert/strict';
import test from 'node:test';
import { ProposalDiscoveryInput } from '../lib/discovery/proposal-intake.ts';

test('accepts partial client discovery and trims whitespace', () => {
  assert.deepEqual(ProposalDiscoveryInput.parse({ priority: '  Assign each inquiry  ', successMeasure: 'Check the handoff log' }), {
    priority: 'Assign each inquiry', successMeasure: 'Check the handoff log',
  });
});

test('rejects an empty section or empty answer', () => {
  assert.equal(ProposalDiscoveryInput.safeParse({}).success, false);
  assert.equal(ProposalDiscoveryInput.safeParse({ baseline: ' ' }).success, false);
});

test('enforces length and rejects undeclared verification flags', () => {
  assert.equal(ProposalDiscoveryInput.safeParse({ priority: 'a'.repeat(1201) }).success, false);
  for (const flag of ['verified', 'mayQuote', 'approved', 'reviewerId']) {
    assert.equal(ProposalDiscoveryInput.safeParse({ priority: 'Assign inquiry', [flag]: true }).success, false, flag);
  }
});
