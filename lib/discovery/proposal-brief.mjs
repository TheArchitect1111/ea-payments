// Shared by staff intake, Factory research and the server-side proposal composer.
// Preserve the original answers. Presence is never verification or quote permission.
const questions = {
  priority: 'What should change first, and why now?',
  currentProcess: 'What happened the last time?',
  impact: 'Who is affected and how?',
  baseline: 'What do you measure today?',
  constraints: 'What must stay in place?',
  successMeasure: 'What observable result would count as success?',
};
export function proposalBrief(answers = {}) {
  const missing = Object.keys(questions).filter(k => typeof answers?.[k] !== 'string' || !answers[k].trim());
  return {
    policyId:'EA_PROPOSAL_EXCELLENCE_V1', state:'PRELIMINARY_ONLY',
    requiredNext:'VERIFY_CLIENT_NEEDS_AND_OUTCOMES',
    clarify:missing.map(k => questions[k]),
    outline:['Client situation and desired result','Response and acceptance evidence','Investment and next action'],
  };
}
