import { randomUUID } from 'node:crypto';
import { artifactSha256, policy, proposalSha256 } from '../client-first-policy/gate.mjs';
import { encodeProposalEmailEnvelope } from '../client-first-policy/publisher-envelope.mjs';
import { stageSyntheticPublisherIntent } from '../client-first-policy/publisher-stage.mjs';
import { rehearsal } from './proposal-rehearsal.mjs';

export const PUBLISHER_REHEARSAL_BRANCH = 'ea/proposal-publisher-intent-c05-20261220';
export const CLOSE_COMMISSIONING_BRANCH = 'ea/close-settlement-rehearsal-20261221';
const checks = ['buyerOpening','sourceFidelity','needSolutionTraceability','credibleOutcomes','commercialClarity','mobileOrRequiredFormat'];
const mailbox = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const normalize = v => typeof v === 'string' ? v.trim().toLowerCase() : '';
const coordinates = ['organizationId','commit','host','preparerId','reviewerId'];
const channels = ['admin','ctp'];
const sha = /^[a-f0-9]{64}$/u;

export class PublisherRehearsalError extends Error {
  constructor(code,status=409) { super(code); this.code=code; this.status=status; }
}
export function publisherRehearsalEnabled(env) {
  return env.VERCEL==='1' && env.VERCEL_ENV==='preview' &&
    env.VERCEL_TARGET_ENV!=='production' &&
    (env.VERCEL_GIT_COMMIT_REF===PUBLISHER_REHEARSAL_BRANCH ||
      (env.VERCEL_GIT_COMMIT_REF===CLOSE_COMMISSIONING_BRANCH && env.EA_CLOSE_TEST_COMMISSIONING_ENABLED==='1')) &&
    env.EA_FACTORY_PREVIEW_STORAGE==='1' && env.EA_CLIENT_FIRST_PUBLISHER_REHEARSAL==='1';
}
export function resolvePublisherScope(context,env) {
  if (!publisherRehearsalEnabled(env)) throw new PublisherRehearsalError('PUBLISHER_PILOT_NOT_AVAILABLE',404);
  const organizationId=context?.organizationId;
  const actorId=normalize(context?.actor?.email);
  const reviewerId=normalize(env.EA_CLIENT_FIRST_PILOT_REVIEWER_EMAIL);
  const preparerId=normalize(env.EA_CLIENT_FIRST_PILOT_PREPARER_EMAIL);
  const commit=env.VERCEL_GIT_COMMIT_SHA, host=env.VERCEL_URL;
  if (![preparerId,reviewerId].every(v=>mailbox.test(v)) || preparerId===reviewerId ||
      !/^[a-f0-9]{40}$/u.test(commit??'') || !/^[a-z0-9.-]+\.vercel\.app$/u.test(host??'')) {
    throw new PublisherRehearsalError('PUBLISHER_PILOT_CONFIGURATION_REQUIRED',503);
  }
  if (!organizationId || organizationId!==env.EA_CLIENT_FIRST_PILOT_TENANT || ![preparerId,reviewerId].includes(actorId)) {
    throw new PublisherRehearsalError('PUBLISHER_PILOT_FORBIDDEN',403);
  }
  return { kind:'authorized-synthetic-preview',organizationId,actorId,reviewerId,preparerId,commit,host };
}
const match=(a,b,keys)=>keys.every(k=>a?.[k]===b?.[k]);
const boundedRows=(rows,scope)=>rows.filter(row=>match(row,scope,coordinates));
function build(row) {
  const {proposal,body}=rehearsal({id:row.id,revision:row.revision,authorId:row.preparerId,scenario:row.channel==='admin'?'handoff':'portal'});
  const esc=s=>s.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
  const envelope={organizationId:row.organizationId,proposalId:row.id,revision:row.revision,channel:row.channel,
    from:'publisher-fixture@example.invalid',to:'publisher-fixture-'+row.channel+'@example.invalid',replyTo:null,
    subject:'Synthetic proposal rehearsal: '+row.channel,html:'<pre>'+esc(body)+'</pre>',text:body};
  const artifactBytes=encodeProposalEmailEnvelope(envelope);
  return {proposal,envelope,artifactBytes,artifactSha256:artifactSha256(artifactBytes),proposalSha256:proposalSha256(proposal)};
}
function bound(row,data) {
  if (!match(row,data,['artifactSha256','proposalSha256'])) throw new PublisherRehearsalError('PUBLISHER_PILOT_REVISION_CHANGED');
}
function view(row) {
  const data=build(row);
  bound(row,data);
  if (row.receipt && (!row.review || !match(row.receipt,row,['organizationId','commit','host','channel','revision','artifactSha256','proposalSha256']) ||
      row.receipt.reviewId!==row.review.id || row.receipt.proposalId!==row.id || row.receipt.mode!=='STAGED_NO_DELIVERY' ||
      row.receipt.deliveryEnabled!==false || row.receipt.envelopeBase64!==data.artifactBytes.toString('base64'))) {
    throw new PublisherRehearsalError('PUBLISHER_PILOT_READBACK_NOT_VERIFIED',503);
  }
  return {id:row.id,channel:row.channel,revision:row.revision,envelope:data.envelope,
    clientWords:data.proposal.discovery.sources[0].excerpt,checks,artifactSha256:data.artifactSha256,proposalSha256:data.proposalSha256,
    reviewId:row.review?.id,receiptId:row.receipt?.id,
    status:row.receipt?'STAGED_NO_DELIVERY':row.review?'REVIEW_RECORDED':'PENDING_REVIEW',deliveryEnabled:false};
}
export function visiblePublisherRehearsals(state,scope) {
  return boundedRows(state.proposalPublisherRehearsals??[],scope).map(view);
}

/** Mutates one record only in the supplied existing EACP versioned CAS callback.
 * The caller supplies trusted auth and store adapters. No provider/legacy send.
 */
export async function persistPublisherRehearsal({scope,input,update,read,newId=randomUUID,now=()=>new Date()}) {
  if (!channels.includes(input.channel)) throw new PublisherRehearsalError('PUBLISHER_PILOT_COMMAND_INVALID',400);
  let expected;
  await update(async state=>{
    const all=state.proposalPublisherRehearsals??[];
    const rows=boundedRows(all,scope);
    const current=rows.find(r=>r.channel===input.channel);
    let next;
    if (input.action==='prepare') {
      if (scope.actorId!==scope.preparerId) throw new PublisherRehearsalError('PUBLISHER_PILOT_PREPARER_REQUIRED',403);
      if (current) {expected=view(current);return false;}
      if (all.length>=50) throw new PublisherRehearsalError('PUBLISHER_PILOT_RECORD_LIMIT');
      const [organizationId,commit,host,preparerId,reviewerId]=coordinates.map(k=>scope[k]);
      const row={id:'publisher-'+newId(),organizationId,commit,host,preparerId,reviewerId,channel:input.channel,revision:'synthetic-v1'};
      const data=build(row);
      next={...row,artifactSha256:data.artifactSha256,proposalSha256:data.proposalSha256};
    } else {
      if (!current || current.id!==input.id) throw new PublisherRehearsalError('PUBLISHER_PILOT_RECORD_NOT_FOUND',404);
      if (!sha.test(input.artifactSha256??'') || !sha.test(input.proposalSha256??'')) throw new PublisherRehearsalError('PUBLISHER_PILOT_COMMAND_INVALID',400);
      bound(current,input);
      const data=build(current);
      bound(current,data);
      if (input.action==='review') {
        if (scope.actorId!==scope.reviewerId || scope.actorId===current.preparerId) throw new PublisherRehearsalError('PUBLISHER_PILOT_REVIEWER_REQUIRED',403);
        if (!input.checks || Object.keys(input.checks).length!==checks.length || !checks.every(k=>input.checks[k]===true)) throw new PublisherRehearsalError('PUBLISHER_PILOT_CHECKS_REQUIRED');
        if (current.review) {expected=view(current);return false;}
        next={...current,review:{id:newId(),proposalId:current.id,revision:current.revision,policyId:policy.id,
          reviewerId:scope.actorId,decision:'pass',reviewedAt:now().toISOString(),checks:input.checks,
          artifactSha256:data.artifactSha256,proposalSha256:data.proposalSha256}};
      } else if (input.action==='stage') {
        const outcome=await stageSyntheticPublisherIntent({scope:{...scope,channel:current.channel},
          request:{proposalId:current.id,revision:current.revision},
          candidate:{...current,proposal:data.proposal,artifactBytes:data.artifactBytes},
          existing:current.receipt,newId});
        if (outcome.status!=='STAGED_NO_DELIVERY') throw new PublisherRehearsalError('PUBLISHER_PILOT_STAGING_DENIED',403);
        if (!outcome.changed) {expected=view(current);return false;}
        next={...current,receipt:outcome.receipt};
      } else throw new PublisherRehearsalError('PUBLISHER_PILOT_COMMAND_INVALID',400);
    }
    expected=view(next);
    state.proposalPublisherRehearsals=[...all.filter(row=>row.id!==next.id),next];
  });
  const observed=visiblePublisherRehearsals(await read(),scope).find(r=>r.id===expected?.id);
  if (!expected || !observed || !match(observed,expected,['id','channel','revision','artifactSha256','proposalSha256','reviewId','receiptId','status'])) {
    throw new PublisherRehearsalError('PUBLISHER_PILOT_READBACK_NOT_VERIFIED',503);
  }
  return observed;
}
