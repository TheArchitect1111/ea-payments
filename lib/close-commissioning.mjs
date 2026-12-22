import {createHash} from 'node:crypto';
import {CLOSE_COMMISSIONING_BRANCH,publisherRehearsalEnabled,visiblePublisherRehearsals} from './discovery/publisher-rehearsal.mjs';

const same=(a,b,keys)=>keys.every(k=>a?.[k]===b?.[k]);
const coordinates=['organizationId','commit','host','preparerId','reviewerId'];
const orderKeys=['environment','tenantId','proposalId','proposalSha256','testAccountId','recordId','totalCents','depositCents','currency'];
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const digest=v=>createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');
const accountId=/^acct_[A-Za-z0-9]{8,}$/u;
const hash=/^[a-f0-9]{64}$/u;
const reject=(code,status=409)=>{throw Object.assign(new Error(code),{code,status});};

export function closeCommissioningEnabled(env) {
  return publisherRehearsalEnabled(env)&&env.VERCEL_GIT_COMMIT_REF===CLOSE_COMMISSIONING_BRANCH&&
    env.EA_CLOSE_TEST_COMMISSIONING_ENABLED==='1'&&accountId.test(env.EA_CLOSE_APPROVED_TEST_ACCOUNT_ID??'');
}
function scopedRow(state,scope,id) {
  const rows=(state.proposalPublisherRehearsals??[]).filter(r=>r.id===id&&r.channel==='admin'&&same(r,scope,coordinates));
  if(rows.length!==1)reject('CLOSE_PUBLISHER_RECORD_NOT_FOUND',404);
  const row=rows[0],v=visiblePublisherRehearsals({proposalPublisherRehearsals:[row]},scope)[0];
  if(v?.status!=='STAGED_NO_DELIVERY'||!v.receiptId||row.review?.reviewerId!==scope.reviewerId||
     row.review?.decision!=='pass'||!v.checks.every(k=>row.review.checks?.[k]===true))
    reject('CLOSE_PUBLISHER_RECEIPT_REQUIRED');
  return {row,v};
}
function termsFor(row,v,approvedAccount) {
  // Exact fixed synthetic website proposal from proposal-rehearsal.mjs, $500,
  // one full-value test payment. Not a real agreement, quote or customer record.
  return {environment:'test',tenantId:row.organizationId,proposalId:row.id,proposalSha256:v.proposalSha256,
    artifactSha256:v.artifactSha256,publisherReceiptId:v.receiptId,testAccountId:approvedAccount,
    recordId:'synthetic-close-'+digest({tenant:row.organizationId,id:row.id,revision:v.proposalSha256}).slice(0,32),
    totalCents:50000,depositCents:50000,currency:'usd',commit:row.commit,host:row.host,agreementKind:'SYNTHETIC_REHEARSAL_ONLY'};
}
function view(row,v,approvedAccount) {
  const terms=termsFor(row,v,approvedAccount),termsSha256=digest(terms),draft=row.closeOrderDraft,order=row.closeTestOrder;
  if(!draft){if(order)reject('CLOSE_COMMISSIONING_CONFLICT');return {status:'NOT_PREPARED',terms,termsSha256,deliveryEnabled:false};}
  if(draft.termsSha256!==termsSha256||digest(draft.terms)!==termsSha256||draft.preparedBy!==row.preparerId)
    reject('CLOSE_ORDER_TERMS_CHANGED');
  const a=draft.approval;
  if(a){
    const id=digest({termsSha256,reviewerId:row.reviewerId,agreementKind:terms.agreementKind});
    if(a.id!==id||a.reviewerId!==row.reviewerId||a.termsSha256!==termsSha256||a.agreementKind!==terms.agreementKind||
       !order||!same(order,terms,orderKeys)||order.status!=='APPROVED_IMMUTABLE'||order.revoked!==false||order.agreementReceiptId!==id)
      reject('CLOSE_ORDER_APPROVAL_CHANGED');
  }else if(order)reject('CLOSE_COMMISSIONING_CONFLICT');
  return {status:a?'APPROVED_SYNTHETIC_ORDER':'PENDING_INDEPENDENT_ORDER_APPROVAL',terms,termsSha256,
    agreementReceiptId:a?.id??null,handoffId:order?.handoff?.id??null,launchId:order?.factoryLaunchId??null,sessionBound:!!order?.sessions?.deposit,deliveryEnabled:false};
}
function validateScope(scope,approvedAccount) {
  if(scope?.kind!=='authorized-synthetic-preview'||!coordinates.every(k=>typeof scope[k]==='string'&&scope[k])||
     scope.preparerId.trim().toLowerCase()===scope.reviewerId.trim().toLowerCase()||
     ![scope.preparerId,scope.reviewerId].includes(scope.actorId)||!accountId.test(approvedAccount??''))
    reject('CLOSE_COMMISSIONING_SCOPE_REQUIRED',403);
}
function readScopedCommissioning({state,scope,approvedAccount,proposalId}) {
  validateScope(scope,approvedAccount);
  const {row,v}=scopedRow(state,scope,proposalId);
  return {row,record:view(row,v,approvedAccount)};
}
export function readCloseCommissioning(args) {
  const {row,record}=readScopedCommissioning(args);
  const order=row.closeTestOrder, settlement=order?.receipts?.deposit;
  const paidEvidence=hash.test(settlement?.id??'')&&settlement.revoked===false;
  const handoffEvidence=paidEvidence&&hash.test(order?.handoff?.id??'')&&order.handoff.settlementReceiptId===settlement.id;
  const nextAction=record.status==='NOT_PREPARED'?'PREPARE_TEST_ORDER':
    record.status==='PENDING_INDEPENDENT_ORDER_APPROVAL'?'AWAIT_INDEPENDENT_TEST_ORDER_APPROVAL':
    !record.sessionBound?'BIND_AUTHORIZED_TEST_SESSION':
    !paidEvidence?'AWAIT_VERIFIED_TEST_SETTLEMENT':
    !handoffEvidence?'VERIFY_TEST_HANDOFF_RECEIPT':
    'CHECK_FACTORY_HANDOFF_READBACK';
  return {...record,nextAction,lifecycleClosed:false};
}
export async function persistCloseCommissioning({scope,approvedAccount,input,read,update}) {
  validateScope(scope,approvedAccount);
  let expected;
  await update(state=>{
    const {row,v}=scopedRow(state,scope,input.proposalId);
    const current=view(row,v,approvedAccount);
    if(input.action==='prepare'){
      if(scope.actorId!==scope.preparerId)reject('CLOSE_PREPARER_REQUIRED',403);
      if(current.status!=='NOT_PREPARED'){expected=current;return false;}
      row.closeOrderDraft={terms:current.terms,termsSha256:current.termsSha256,preparedBy:scope.actorId};
    }else if(input.action==='approve'){
      if(scope.actorId!==scope.reviewerId)reject('CLOSE_REVIEWER_REQUIRED',403);
      if(!row.closeOrderDraft||!hash.test(input.termsSha256??'')||input.termsSha256!==current.termsSha256||
         input.acceptSyntheticAgreement!==true)reject('CLOSE_EXACT_SYNTHETIC_AGREEMENT_REQUIRED');
      if(current.status==='APPROVED_SYNTHETIC_ORDER'){expected=current;return false;}
      const t=current.terms,id=digest({termsSha256:current.termsSha256,reviewerId:scope.actorId,agreementKind:t.agreementKind});
      row.closeOrderDraft.approval={id,reviewerId:scope.actorId,termsSha256:current.termsSha256,agreementKind:t.agreementKind};
      row.closeTestOrder={...Object.fromEntries(orderKeys.map(k=>[k,t[k]])),status:'APPROVED_IMMUTABLE',revoked:false,
        agreementReceiptId:id,sessions:{}};
    }else reject('CLOSE_COMMISSIONING_COMMAND_INVALID',400);
    expected=view(row,v,approvedAccount);
  });
  const {record:observed}=readScopedCommissioning({state:await read(),scope,approvedAccount,proposalId:input.proposalId});
  if(!expected||digest(observed)!==digest(expected))reject('CLOSE_COMMISSIONING_READBACK_FAILED',503);
  return observed;
}
