import { createHash } from 'node:crypto';
import { assessCloseSettlement } from './close-settlement-admission.mjs';

const equal=(a,b)=>a===b;
const same=(a,b,keys)=>keys.every(k=>equal(a?.[k],b?.[k]));
const coords=['organizationId','commit','host','preparerId','reviewerId'];
const hex=/^[a-f0-9]{64}$/u;
const deny=(reason)=>{throw new Error(reason);};
const canonical=(v)=>v===undefined?null:Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const digest=(value)=>createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
const validString=v=>typeof v==='string'&&v.length>0;
const own=(o,k)=>o&&Object.hasOwn(o,k);

/**
 * Only an existing, separately authorized synthetic Preview administrator may call
 * this service through the existing EACP tenant CAS. No HTTP route is exposed here.
 * Test order terms and provider-session binding MUST already be persisted by an
 * independently authorized commissioning adapter; publisher review alone is not
 * buyer agreement or a commercial approval. The verified-session adapter must
 * retrieve the session from the approved test Stripe account after verifying the
 * provider event. Never pass browser JSON or use a live Stripe account.
 */
export async function reconcileCloseTestSettlement({scope,proposalId,stage,loadVerifiedSession,update,read}) {
  if(scope?.kind!=='authorized-synthetic-preview'||!coords.every(k=>validString(scope[k]))||
     !/^[a-f0-9]{40}$/u.test(scope.commit)||!/^[-a-z0-9.]+\.vercel\.app$/u.test(scope.host)||
     scope.actorId!==scope.preparerId||scope.preparerId.trim().toLowerCase()===scope.reviewerId.trim().toLowerCase())
    deny('CLOSE_TEST_SCOPE_REQUIRED');
  if(!validString(proposalId)||!['deposit','final'].includes(stage))deny('CLOSE_TEST_COMMAND_INVALID');
  const load=(state)=>{
    const rows=(state.proposalPublisherRehearsals??[]).filter(r=>r.id===proposalId&&same(r,scope,coords)&&r.channel==='admin');
    if(rows.length!==1)deny('CLOSE_TEST_PROPOSAL_NOT_FOUND');
    const row=rows[0],order=row.closeTestOrder;
    const r=row.receipt,review=row.review;
    if(!r||!review||review.decision!=='pass'||review.reviewerId!==scope.reviewerId||
       !same(r,row,['organizationId','commit','host','channel','revision','proposalSha256','artifactSha256'])||
       r.proposalId!==row.id||r.reviewId!==review.id||r.mode!=='STAGED_NO_DELIVERY'||r.deliveryEnabled!==false||
       !hex.test(row.proposalSha256??'')||!hex.test(row.artifactSha256??'')||
       !same(review,row,['revision','proposalSha256','artifactSha256'])||review.proposalId!==row.id||
       !order||order.environment!=='test'||order.status!=='APPROVED_IMMUTABLE'||order.revoked!==false||
       order.proposalSha256!==row.proposalSha256||order.tenantId!==scope.organizationId||
       order.proposalId!==row.id||!validString(order.agreementReceiptId)||
       !validString(order.testAccountId)||!validString(order.recordId)||
       !Number.isSafeInteger(order.totalCents)||order.totalCents<=0||
       !Number.isSafeInteger(order.depositCents)||order.depositCents<=0||order.depositCents>order.totalCents||
       order.currency!=='usd')deny('CLOSE_TEST_APPROVED_ORDER_REQUIRED');
    const expectedSession=own(order.sessions,stage)?order.sessions[stage]:null;
    if(!validString(expectedSession))deny('CLOSE_TEST_SESSION_BINDING_REQUIRED');
    return {row,order,expectedSession};
  };
  const initial=load(await read());
  // The exact order coordinates may not change while provider evidence is fetched.
  const immutable=(o)=>({environment:o.environment,status:o.status,revoked:o.revoked,tenantId:o.tenantId,proposalId:o.proposalId,
    proposalSha256:o.proposalSha256,agreementReceiptId:o.agreementReceiptId,testAccountId:o.testAccountId,recordId:o.recordId,
    totalCents:o.totalCents,depositCents:o.depositCents,currency:o.currency,
    depositSession:o.sessions?.deposit,finalSession:o.sessions?.final});
  const initialDigest=digest(immutable(initial.order));
  const provider=await loadVerifiedSession({sessionId:initial.expectedSession,testAccountId:initial.order.testAccountId});
  if(provider?.accountId!==initial.order.testAccountId||provider?.eventVerified!==true||provider?.session?.livemode!==false)
    deny('CLOSE_TEST_PROVIDER_EVIDENCE_REQUIRED');
  const session=provider.session;
  let expectedReadback;
  await update(state=>{
    const {row,order,expectedSession}=load(state);
    if(digest(immutable(order))!==initialDigest||expectedSession!==initial.expectedSession)deny('CLOSE_TEST_ORDER_CHANGED');
    const receipts=order.receipts??{};
    const deposit=receipts.deposit;
    const depositValid=deposit?.status==='SETTLEMENT_RECORDED'&&deposit.revoked===false&&
      deposit.tenantId===order.tenantId&&deposit.proposalId===row.id&&deposit.recordId===order.recordId&&
      deposit.revisionSha256===row.proposalSha256&&deposit.stage==='deposit'&&deposit.sessionId===order.sessions.deposit&&
      deposit.amountCents===order.depositCents&&deposit.currency===order.currency&&validString(deposit.paymentIntent)&&
      deposit.id===digest(deposit.binding??null)&&same(deposit,deposit.binding,['tenantId','proposalId','recordId','revisionSha256','stage','sessionId','paymentIntent','amountCents','currency']);
    const expected={environment:'test',status:order.status,agreementAccepted:true,revoked:order.revoked,
      tenantId:order.tenantId,proposalId:row.id,recordId:order.recordId,revisionSha256:row.proposalSha256,
      stage,sessionId:expectedSession,amountCents:stage==='deposit'?order.depositCents:order.totalCents-order.depositCents,
      currency:order.currency,depositSettled:depositValid};
    const prior=own(receipts,stage)?receipts[stage]:null;
    if(own(receipts,stage)&&(!prior||prior.id!==digest(prior.binding??null)||
       !same(prior,prior.binding,['tenantId','proposalId','recordId','revisionSha256','stage','sessionId','paymentIntent','amountCents','currency'])))
      deny('CLOSE_TEST_RECEIPT_CORRUPT');
    const admission=assessCloseSettlement(expected,session,prior);
    if(admission.decision==='HOLD')deny(admission.reason);
    const other=receipts[stage==='deposit'?'final':'deposit'];
    if(other&&(other.sessionId===session.id||other.paymentIntent===session.payment_intent))deny('CLOSE_TEST_DUPLICATE_PROVIDER_REFERENCE');
    const receipt=prior??{...admission.binding,binding:admission.binding,id:digest(admission.binding),status:'SETTLEMENT_RECORDED',revoked:false};
    const nextReceipts={...receipts,[stage]:receipt};
    // A handoff is an inert intention, not a Factory project, permission, or delivery.
    const full=stage==='final'||(stage==='deposit'&&order.depositCents===order.totalCents);
    let handoff=order.handoff??null;
    if(full){
      const desired={id:digest({tenant:row.organizationId,proposal:row.id,revision:row.proposalSha256,settlement:receipt.id}),
        status:'HELD_NO_FACTORY_WRITE',tenantId:row.organizationId,proposalId:row.id,revisionSha256:row.proposalSha256,
        settlementReceiptId:receipt.id,fulfillmentAuthorized:false};
      if(handoff&&digest(handoff)!==digest(desired))deny('CLOSE_TEST_HANDOFF_CONFLICT');
      handoff=desired;
    }else if(handoff&&!receipts.final)deny('CLOSE_TEST_HANDOFF_CONFLICT');
    expectedReadback={receiptId:receipt.id,handoffId:handoff?.id??null,stage,receipt,handoff};
    if(prior&&digest(order.handoff??null)===digest(handoff))return false;
    row.closeTestOrder={...order,receipts:nextReceipts,handoff};
  });
  const observed=load(await read()).order;
  if(digest(immutable(observed))!==initialDigest||!expectedReadback||
     digest(observed.receipts?.[stage])!==digest(expectedReadback.receipt)||
     digest(observed.handoff??null)!==digest(expectedReadback.handoff))
    deny('CLOSE_TEST_READBACK_NOT_VERIFIED');
  return {receiptId:expectedReadback.receiptId,handoffId:expectedReadback.handoffId,stage,
    status:'TEST_SETTLEMENT_RECONCILED',fulfillmentAuthorized:false,deliveryEnabled:false};
}
