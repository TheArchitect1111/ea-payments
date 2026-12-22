// Pure non-authorizing test-settlement admission. Inputs must come from an authenticated authoritative quote/session store and verified Stripe events, not request JSON. No IO or live integration.
export function assessCloseSettlement(expected,session,prior=null){
 const hold=reason=>({decision:"HOLD",reason,fulfillmentAuthorized:false});
 if(!expected||!session||expected.environment!=="test"||session.livemode!==false)return hold("TEST_SCOPE_REQUIRED");
 if(expected.status!=="APPROVED_IMMUTABLE"||!expected.agreementAccepted||expected.revoked)return hold("APPROVED_TERMS_REQUIRED");
 const ids=["tenantId","proposalId","recordId","revisionSha256","sessionId"];
 if(ids.some(k=>typeof expected[k]!=="string"||!expected[k].trim())||!/^[0-9a-f]{64}$/.test(expected.revisionSha256))return hold("EXPECTED_BINDING_REQUIRED");
 if(!["deposit","final"].includes(expected.stage)||!Number.isSafeInteger(expected.amountCents)||expected.amountCents<=0||expected.currency!=="usd")return hold("EXPECTED_AMOUNT_OR_STAGE_INVALID");
 if(expected.stage==="final"&&!expected.depositSettled)return hold("DEPOSIT_NOT_SETTLED");
 if(session.mode!=="payment"||session.status!=="complete"||session.payment_status!=="paid")return hold("PAYMENT_NOT_SETTLED");
 if(session.id!==expected.sessionId||typeof session.payment_intent!=="string"||!session.payment_intent.trim())return hold("SESSION_OR_INTENT_MISMATCH");
 const metadata=session.metadata??{};
 if(metadata.tenantId!==expected.tenantId||metadata.proposalId!==expected.proposalId||metadata.airtableRecordId!==expected.recordId||metadata.revisionSha256!==expected.revisionSha256||metadata.paymentStage!==expected.stage)return hold("QUOTE_BINDING_MISMATCH");
 if(session.amount_total!==expected.amountCents||session.currency!==expected.currency)return hold("AMOUNT_OR_CURRENCY_MISMATCH");
 const binding={tenantId:expected.tenantId,proposalId:expected.proposalId,recordId:expected.recordId,revisionSha256:expected.revisionSha256,stage:expected.stage,sessionId:session.id,paymentIntent:session.payment_intent,amountCents:session.amount_total,currency:session.currency};
 if(prior!==null){
  if(!prior||prior.status!=="SETTLEMENT_RECORDED"||prior.revoked||Object.keys(binding).some(k=>prior[k]!==binding[k]))return hold("PRIOR_RECEIPT_CONFLICT_OR_REVOKED");
  return {decision:"REPLAY_EXISTING_RECEIPT",binding,fulfillmentAuthorized:false};
 }
 return {decision:"ELIGIBLE_FOR_ATOMIC_RECONCILIATION",binding,fulfillmentAuthorized:false};
}
