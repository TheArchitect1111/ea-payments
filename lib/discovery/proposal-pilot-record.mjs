import { rehearsal } from './proposal-rehearsal.mjs';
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
      !['ea/client-first-proposal-discovery-20261220','ea/issue-32-narrative'].includes(environment.VERCEL_GIT_COMMIT_REF) ||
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
  const {proposal,body,allocation,warnings,sourceRefs}=rehearsal(record);
  const clientText=proposal.discovery.sources[0].excerpt;
  // This is deliberately not a deliverable email. The reserved destination is
  // included in the hash to prove recipient binding, but is never resolved.
  const envelope = {
    mode:'synthetic-no-delivery', to:'proposal-pilot@example.invalid',
    subject:'Synthetic Proposal Review Fixture (No Delivery)',
    body,
    commercial:proposal.commercial,
    binding:{ tenant:record.organizationId, commit:record.commit, host:record.host, revision:record.revision },
  };
  const bytes = Buffer.from(JSON.stringify(envelope));
  return {
    proposal, bytes,
    view: { sources:sourceRefs,allocation,warnings,exception:proposal.formalException?.reason,offering:proposal.offering,division:proposal.division,authoring:proposal.authoring,id:record.id, revision:record.revision, state:record.receipt ? 'STAGED_NO_DELIVERY' : record.review ? 'REVIEW_RECORDED' : 'PENDING_REVIEW',
      receiptId:record.receipt?.id, reviewId:record.review?.id, envelope,
      clientWords:clientText, sourceRef:proposal.discovery.sources[0].ref, checks:proposal.formalException?[...CHECKS,'formalExceptionAccepted']:[...CHECKS],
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
    const scenario=request.scenario??'handoff';
    const existing = listCurrentPilotRecords(records, scope).find(x => x.authorId === scope.actorId && x.scenario===scenario);
    if (existing) return { record: existing, changed: false };
    if (records.length >= 50) throw new ProposalPilotError('PILOT_RECORD_LIMIT');
    const record = { id:'pilot-'+newId(), organizationId:scope.organizationId, commit:scope.commit, host:scope.host,
      authorId:scope.actorId, scenario, revision:'fixture-v2' };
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
    if (!request.checks || Object.keys(request.checks).length !== view.checks.length ||
        !view.checks.every(key => request.checks[key] === true)) throw new ProposalPilotError('PILOT_CHECKS_REQUIRED');
    if (record.review) {
      if (record.review.reviewerId !== scope.reviewerId) throw new ProposalPilotError('PILOT_REVIEWER_CHANGED');
      return {record, changed:false};
    }
    const review={id:newId(),policyId:policy.id,proposalId:record.id,revision:record.revision,
      reviewerId:scope.actorId,reviewedAt:now.toISOString(),decision:'pass',checks:request.checks,
      ...(proposal.formalException?{formalExceptionAccepted:request.checks.formalExceptionAccepted===true}:{}),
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
