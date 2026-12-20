import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CLIENT_WORDS_QUESTIONS, CLIENT_WORDS_LIMIT, collectClientWords } from '../lib/discovery/client-words.ts';
import { ProposalDiscoveryInput } from '../lib/discovery/proposal-intake.ts';
import { isClientFirstReleasePilot } from '../lib/discovery/proposal-release-pilot.ts';

test('retains punctuation, whitespace, Unicode and line breaks exactly', () => {
  const priority = '  “I keep asking: Who owns the next step?”\r\nIt happened twice.  ';
  const currentProcess = 'First, we check the handoff log.\nThen we call back.';
  const submitted = collectClientWords(key => ({ priority, currentProcess, baseline: '  ' } as Record<string, string>)[key]);
  const expected = { priority, currentProcess };
  assert.deepEqual(submitted, expected);
  assert.deepEqual(ProposalDiscoveryInput.parse(JSON.parse(JSON.stringify(submitted))), expected);
});

test('UI prompts and strict server schema cover identical stable keys', () => {
  for (const [key] of CLIENT_WORDS_QUESTIONS) {
    assert.deepEqual(ProposalDiscoveryInput.parse({ [key]: 'A client answer' }), { [key]: 'A client answer' });
  }
  assert.equal(new Set(CLIENT_WORDS_QUESTIONS.map(([key])=>key)).size,CLIENT_WORDS_QUESTIONS.length);
});

test('rejects empty, oversized and unsupported control input', () => {
  for (const input of [{}, { baseline: ' ' }, { priority: 'a'.repeat(CLIENT_WORDS_LIMIT + 1) }, { priority: 'a\0b' }]) {
    assert.equal(ProposalDiscoveryInput.safeParse(input).success, false);
  }
});

test('cannot claim verification, quote permission or an approval', () => {
  for (const flag of ['verified', 'mayQuote', 'approved', 'reviewerId']) {
    assert.equal(ProposalDiscoveryInput.safeParse({ priority: 'Assign inquiry', [flag]: true }).success, false, flag);
  }
});

test('pilot scope is exact Preview, never Production or another branch', () => {
  const VERCEL_GIT_COMMIT_REF = 'ea/client-first-proposal-discovery-20261220';
  assert.equal(isClientFirstReleasePilot({ VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF }), true);
  assert.equal(isClientFirstReleasePilot({ VERCEL_ENV: 'production', VERCEL_GIT_COMMIT_REF }), false);
  assert.equal(isClientFirstReleasePilot({ VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'other' }), false);
  assert.equal(isClientFirstReleasePilot({}), false);
});

const file = (path: string) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('pilot approval must return before status, quote or mail side effects', () => {
  const route = file('app/api/admin/proposals/[id]/route.ts');
  const guard = route.indexOf('CLIENT_FIRST_PROPOSAL_REVIEW_REQUIRED');
  assert.ok(route.indexOf('await requireAdminActionFromRequest') < guard && guard > 0);
  assert.ok(guard < route.indexOf('await updateProposal('));
  assert.ok(guard < route.indexOf('await sendProposalEmail('));
  const intake = file('app/api/assessment/submit/route.ts');
  assert.ok(intake.indexOf('CLIENT_FIRST_PROPOSAL_INTAKE_ONLY') > 0);
  assert.ok(intake.indexOf('CLIENT_FIRST_PROPOSAL_INTAKE_ONLY') < intake.indexOf('await req.text()'));
  assert.doesNotMatch(intake, /console\.log\(.*(?:raw body|parsed body)/);
});

test('portal writes only after authenticated tenant scope; AI receives no new words', () => {
  const route = file('app/api/portal/forms/submit/route.ts');
  assert.ok(route.indexOf('await guardBrick') > 0 && route.indexOf('await guardBrick') < route.indexOf('await createPortalFormSubmission'));
  assert.match(route, /requireDurable: Boolean\(clientWords\)/);
  assert.match(route, /restored\.data\[key\] !== clientWords\.data\[key\]/);
  const guided = file('app/ea-storefront/product/GuidedIntakeDraft.tsx');
  assert.ok(guided.includes("JSON.stringify({slug,answers,consent:true})"));
  const endpoint = file('app/api/ea-storefront/intake-draft/route.ts');
  assert.ok(endpoint.includes('proposalDiscovery:ProposalDiscoveryInput.optional()'));
});
