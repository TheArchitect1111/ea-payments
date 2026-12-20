import { randomUUID } from 'node:crypto';
import { artifactSha256, policy, proposalSha256 } from '../client-first-policy/gate.mjs';
import { gateProposalRelease } from '../client-first-policy/release-gate.mjs';

export class ProposalPilotError extends Error {
  constructor(code, status = 409) { super(code); this.code = code; this.status = status; }
}

const idPattern = /^[a-z][a-z0-9_-]{0,79}$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const shaPattern = /^[a-f0-9]{64}$/;
const normalizeEmail = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
const CHECKS = ['buyerOpening','sourceFidelity','needSolutionTraceability','credibleOutcomes','commercialClarity','mobileOrRequiredFormat'];

export function resolvePilotScope(context, environment) {
  if (environment.VERCEL_ENV !== 'preview' ||
      environment.VERCEL_GIT_COMMIT_REF !== 'ea/client-first-proposal-discovery-20261220' ||
      environment.EA_FACTORY_PREVIEW_STORAGE !== '1') throw new ProposalPilotError('PILOT_NOT_AVAILABLE', 404);
  const organizationId = context?.organizationId;
  const actorId = normalizeEmail(context?.actor?.email);
  const reviewerId = normalizeEmail(environment.EA_CLIENT_FIRST_PILOT_REVIEWER_EMAIL);
  const commit = environment.VERCEL_GIT_COMMIT_SHA;
  const host = environment.VERCEL_URL;
  if (!organizationId || organizationId !== environment.EA_CLIENT_FIRST_PILOT_TENANT ||
      !emailPattern.test(actorId)) throw new ProposalPilotError('PILOT_TENANT_NOT_AUTHORIZED', 403);
  if (!emailPattern.test(reviewerId) || !/^[a-f0-9]{40}$/.test(commit ?? '') ||
      !/^[a-z0-9.-]+\.vercel\.app$/.test(host ?? '')) {
    throw new ProposalPilotError('PILOT_CONFIGURATION_REQUIRED', 503);
  }
  return { organizationId, actorId, reviewerId, commit, host };
}

export function describeFixture(record, { actorId, reviewerId }) {
  const question = 'Who picks up an inquiry after I hand it off?';
  const clientText = 'Our team cannot tell who owns each inquiry after the first handoff.  ' + question;
  const proposal = {
    id: record.id, policyId: policy.id, revision: record.revision,
    division: 'factory', offering: 'website-design', authorId: record.authorId, mode: 'final',
    discovery: {
      client: 'Example Organization (synthetic)',
      context: 'An example team shares inquiry duty.',
      consequences: 'An inquiry may wait for an owner.',
      sources: [{ id:'notes', kind:'client_record', ref:'synthetic://proposal-pilot/discovery', verified:true, mayQuote:true, excerpt:clientText }],
      constraints: ['Keep the current tools.'], unknowns: [],
      needs: [{ id:'handoff', priority:'high', problem:question, desiredOutcome:'Show one responsible owner for each handoff.', sourceId:'notes',
        baseline:{ state:'unknown', metric:'Unassigned enquiries', measurementPlan:'Count unassigned enquiries in the synthetic inbox.' } }],
    },
    claims: [{ id:'reported', kind:'quote', text:clientText, sourceId:'notes' }],
    solution: [{ id:'routing', needIds:['handoff'], deliverable:'Shared routing guide', approach:'Rehearse with a synthetic queue.',
      acceptance:{ measure:'assigned owner visibility',target:'Every fixture enquiry has a named owner',verification:'Inspect the rehearsal log.' } }],
    commercial: { price:'$500 fixed synthetic amount', scope:'Routing guide', exclusions:'No subscriptions',
      obligations:'Synthetic fixture supplied by EA', timing:'At test kickoff', nextAction:'Review the rehearsal only', termsRef:'Synthetic terms appendix' },
    narrative: [
      {section:'client',needId:'handoff',claimIds:['reported'],text:'“'+clientText+'” The example team needs continuity between shifts and a clear way to locate the next owner. The success measure is seeing who needs to act without repeatedly asking colleagues or looking through a shared thread.'},
      {section:'solution',text:'Pilot a shared routing guide and verify ownership in the rehearsal log.'},
      {section:'investment',text:'$500 fixed synthetic amount. Review the rehearsal only.'},
    ],
  };
  // This is deliberately not a deliverable email. The reserved destination is
  // included in the hash to prove recipient binding, but is never resolved.
  const envelope = {
    mode:'synthetic-no-delivery', to:'proposal-pilot@example.invalid',
    subject:'Synthetic Proposal Review Fixture (No Delivery)',
    body:proposal.narrative.map(s => s.text).join('\n\n'),
    commercial:proposal.commercial,
    binding:{ tenant:record.organizationId, commit:record.commit, host:record.host, revision:record.revision },
  };
  const bytes = Buffer.from(JSON.stringify(envelope));
  return {
    proposal, bytes,
    view: { id:record.id, revision:record.revision, state:record.receipt ? 'STAGED_NO_DELIVERY' : record.review ? 'REVIEW_RECORDED' : 'PENDING_REVIEW',
      receiptId:record.receipt?.id, reviewId:record.review?.id, envelope,
      clientWords:clientText, sourceRef:proposal.discovery.sources[0].ref, checks:CHECKS,
      mayReview:actorId === reviewerId && actorId !== record.authorId,
      mayStage:actorId === record.authorId,
      artifactSha256:artifactSha256(bytes), proposalSha256:proposalSha256(proposal),
      deliveryEnabled:false },
  };
}

export function listCurrentPilotRecords(records, scope) {
  return records.filter(r => r.organizationId === scope.organizationId && r.commit === scope.commit && r.host === scope.host &&
    (r.authorId === scope.actorId || scope.actorId === scope.reviewerId));
}

export async function applyPilotAction({ records, scope, request, now = new Date(), newId = randomUUID }) {
  if (request.action === 'create') {
    if (scope.actorId === scope.reviewerId) throw new ProposalPilotError('REVIEWER_CANNOT_PREPARE', 403);
    const existing = listCurrentPilotRecords(records, scope).find(x => x.authorId === scope.actorId);
    if (existing) return { record: existing, changed: false };
    if (records.length >= 50) throw new ProposalPilotError('PILOT_RECORD_LIMIT');
    const record = { id:'pilot-'+newId(), organizationId:scope.organizationId, commit:scope.commit, host:scope.host,
      authorId:scope.actorId, revision:'fixture-v1' };
    const {view}=describeFixture(record,scope);
    return { record: {...record, artifactSha256:view.artifactSha256, proposalSha256:view.proposalSha256}, changed:true };
  }
  if (!idPattern.test(request.id ?? '')) throw new ProposalPilotError('PILOT_ID_INVALID', 400);
  const record = listCurrentPilotRecords(records,scope).find(r=>r.id===request.id);
  if (!record) throw new ProposalPilotError('PILOT_RECORD_NOT_FOUND',404);
  const {proposal,bytes,view} = describeFixture(record,scope);
  if (![request.artifactSha256, request.proposalSha256].every(x=>shaPattern.test(x ?? '')) ||
      request.artifactSha256 !== record.artifactSha256 || request.proposalSha256 !== record.proposalSha256 ||
      view.artifactSha256 !== record.artifactSha256 || view.proposalSha256 !== record.proposalSha256) {
    throw new ProposalPilotError('PILOT_REVISION_CHANGED');
  }
  if (request.action === 'review') {
    if (scope.actorId !== scope.reviewerId || scope.actorId === record.authorId) throw new ProposalPilotError('PILOT_REVIEWER_REQUIRED',403);
    if (!request.checks || Object.keys(request.checks).length !== CHECKS.length ||
        !CHECKS.every(key => request.checks[key] === true)) throw new ProposalPilotError('PILOT_CHECKS_REQUIRED');
    if (record.review) {
      if (record.review.reviewerId !== scope.reviewerId) throw new ProposalPilotError('PILOT_REVIEWER_CHANGED');
      return {record, changed:false};
    }
    const review={id:newId(),policyId:policy.id,proposalId:record.id,revision:record.revision,
      reviewerId:scope.actorId,reviewedAt:now.toISOString(),decision:'pass',checks:request.checks,
      artifactSha256:record.artifactSha256,proposalSha256:record.proposalSha256};
    return {record:{...record,review},changed:true};
  }
  if (request.action !== 'stage') throw new ProposalPilotError('PILOT_ACTION_INVALID',400);
  if (scope.actorId !== record.authorId) throw new ProposalPilotError('PILOT_PREPARER_REQUIRED',403);
  if (!record.review || record.review.reviewerId !== scope.reviewerId || normalizeEmail(record.review.reviewerId) === normalizeEmail(record.authorId)) {
    throw new ProposalPilotError('PILOT_INDEPENDENT_REVIEW_REQUIRED');
  }
  if (record.receipt) return {record,changed:false};
  let receipt;
  const gate=await gateProposalRelease({proposalId:record.id,revision:record.revision},{
    authorize:async()=>scope,
    loadRevision:async({organizationId,proposalId,revision})=>{
      if (organizationId!==record.organizationId || proposalId!==record.id || revision!==record.revision) return null;
      return {organizationId,proposal,review:record.review,artifactBytes:bytes};
    },
    queueExistingApproval:async({artifactSha256,proposalSha256})=>{
      // Only an EACP rehearsal receipt held for CAS persistence. No real queue or sender.
      receipt={id:newId(),mode:'STAGED_NO_DELIVERY',artifactSha256,proposalSha256,recordedAt:now.toISOString(),reviewId:record.review.id};
      return {accepted:true,receiptId:receipt.id};
    },
  });
  if (gate.status!=='QUEUED_FOR_EXISTING_APPROVAL' || !receipt) throw new ProposalPilotError('PILOT_PREFLIGHT_FAILED');
  return {record:{...record,receipt},changed:true};
}
