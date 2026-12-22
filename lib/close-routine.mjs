import {authorizeCloseBatch,limits,sha} from './run6/close-sandbox-policy.mjs';
import {proposalSha256} from './client-first-policy/gate.mjs';
import {rehearsal} from './discovery/proposal-rehearsal.mjs';

const evidence=Object.freeze({mode:'AUTOMATED_SANDBOX_ONLY',independentAcceptance:false,
  commercialCommitment:false,releaseAuthorized:false,deliveryEnabled:false,fulfillmentAuthorized:false});
function check(ok){
  if(!ok)throw Object.assign(new Error('CLOSE_ROUTINE_CONFLICT'),{code:'CLOSE_ROUTINE_CONFLICT',status:409});
}
function exact(actual,expected){
  return Object.entries(expected).every(([k,value])=>actual?.[k]===value);
}

// A single pre-enrolled mandate slot lives in the canonical tenant EACP CAS.
// Never initialize or replace authority in a request. One mandate pins one
// exact signed batch on one deployment; another deployment must fail closed.
export function checkCloseMandate(root,grant,action='read'){
 const mandate=root?.mandateV1;
 const {mandateDigest,commitment,batch,deployment}=grant;
 check(mandate&&mandate.mandateDigest===mandateDigest&&mandate.commitment===commitment);
 if(mandate.revoked===true){
   check(action==='revoke'&&mandate.batch===batch&&mandate.deployment===deployment);
   return mandate;
 }
 check(mandate.revoked===false);
 if(mandate.batch===null&&mandate.deployment===null){
   check((action==='bind'||action==='revoke')&&!Object.keys(root).some(k=>k.startsWith('batch-')||k.startsWith('request-')));
   mandate.batch=batch;
   mandate.deployment=deployment;
 }
 check(mandate.batch===batch&&mandate.deployment===deployment);
 if(action==='revoke')mandate.revoked=true;
 return mandate;
}

// No publisher decision, signed agreement, launch approval or Codex handoff is created here.
export async function runRoutine({env,context,input,read,update,stripe,secret,store,portalSlug,ledger,mirrorEnrollmentAllowed=false},execute){
  const grant=authorizeCloseBatch({env,context,envelope:input.envelope,slot:input.slot,revokeOnly:input.command==='revoke'});
  const {active,tenant,host,operator,account,batch,requestId,expires,operationsDigest,policyDigest,commit,deployment}=grant;
  const action=input.command;
  check(['bind','settle','handoff','revoke'].includes(action)&&typeof ledger==='function');
  // Revoke at the independent gate before touching the mutable database.
  // For paid simulation operations check the pre-enrolled local slot first,
  // then obtain the single sovereign reservation. Never retry on uncertainty.
  if(action==='revoke')await ledger({phase:'revoke',grant,input});
  else {
    // Only the independently issued, OIDC-authenticated envelope may create a
    // local mirror before the independent ledger records any use. Existing or
    // caller-supplied grant envelopes cannot enroll local authority.
    if(action==='bind'&&mirrorEnrollmentAllowed===true){
      const current=await read();
      if(current.closeAutomation===undefined)await update(state=>{
        if(state.closeAutomation!==undefined)return false;
        state.closeAutomation={mandateV1:{mandateDigest:grant.mandateDigest,commitment:grant.commitment,
          batch:null,deployment:null,revoked:false}};
      });
    }
    const preflight=structuredClone(await read());
    checkCloseMandate(preflight.closeAutomation,grant,action);
    await ledger({phase:'reserve',grant,input});
  }
  const batchKey='batch-'+batch;
  const key='request-'+requestId;
  const proposalId='routine-'+requestId;
  const {proposal}=rehearsal({id:proposalId,revision:'synthetic-v1',authorId:operator,scenario:'handoff'});
  const terms={tenantId:tenant,proposalId,proposalSha256:proposalSha256(proposal),recordId:'synthetic-close-'+requestId,
    currency:limits.currency,totalCents:limits.amountCents};
  const id=sha(JSON.stringify([batch,requestId,terms.proposalSha256]));
  const binding={...evidence,...terms,id,batch,expires,operationsDigest,policyDigest,commit,deployment,
    testAccountId:account,operatorHash:sha(operator)};
  function load(state){
    active();
    const root=state.closeAutomation;
    checkCloseMandate(root,grant);
    const o=root?.[key];
    check(root?.[batchKey]?.revoked===false&&exact(o,binding)&&o.sessions&&o.revoked===false);
    return {o,v:{terms,bindingId:id}};
  }
  if(action==='bind'||action==='revoke'){
    await update(state=>{
      if(action!=='revoke')active();
      const root=state.closeAutomation;
      checkCloseMandate(root,grant,action);
      if(action==='revoke'){
        if(root[batchKey]?.revoked===true)return false;
        root[batchKey]={batch,revoked:true,at:Date.now(),operatorHash:sha(operator)};
        return;
      }
      if(root[key]){load(state);return false;}
      root[batchKey]??={batch,revoked:false};
      check(root[batchKey].revoked===false);
      root[key]={...binding,sessions:{},revoked:false};
    });
    if(action==='revoke'){
      const after=await read();
      check(after.closeAutomation?.mandateV1?.revoked===true&&
        checkCloseMandate(after.closeAutomation,grant,'revoke').revoked===true&&
        after.closeAutomation?.[batchKey]?.revoked===true);
      // Revocation of EACP authority must survive a provider outage.
      const orders=Object.values((await read()).closeAutomation).filter(o=>o?.batch===batch&&o.sessions);
      let pending=false;
      for(const o of orders){
        const sid=o.sessions.deposit;
        if(!sid){pending||=!!o.bindingStartedAt;continue;}
        try{
          check(stripe&&/^cs_test_[A-Za-z0-9]+$/.test(sid)&&(await stripe.accounts.retrieve(null)).id===account);
          const s=await stripe.checkout.sessions.retrieve(sid);
          check(s.id===sid&&s.livemode===false&&s.metadata?.closeAutomation===o.id);
          if(s.status==='open'){
            const closed=await stripe.checkout.sessions.expire(sid);
            check(closed.id===sid&&closed.livemode===false&&closed.status==='expired');
          }else check(s.status==='expired'||(s.status==='complete'&&o.receipt?.sessionId===sid));
        }catch{pending=true;}
      }
      return {...evidence,status:'BATCH_REVOKED',batch,providerReconciliationRequired:pending};
    }
  }
  const routine={id,expires,load,active,read,update,store,context,portalSlug};
  const result=await execute({scope:{host,actorId:operator,preparerId:operator},approvedAccount:account,
    input:{...input,proposalId,action},read,update,stripe,secret},routine);
  load(await read());
  await ledger({phase:'seal',grant,input,result});
  return {...result,...evidence,batch,requestId};
}

export async function recordRoutineSettlement({routine,session,eventId,action,input}){
  const {id,load,read,update,store,context,portalSlug}=routine;
  const receiptId=sha(JSON.stringify([id,session.id,session.payment_intent,eventId]));
  const handoffId=sha('sink:'+receiptId);
  const receipt={receiptId,handoffId,eventId,sessionId:session.id,intent:session.payment_intent,revoked:false};
  function current(state){
    const {o}=load(state);
    check(o.sessions.deposit===session.id&&session.status==='complete'&&session.payment_status==='paid'&&
      typeof session.payment_intent==='string'&&/^pi_[A-Za-z0-9]+$/.test(session.payment_intent));
    return o;
  }
  function confirmed(state){
    const o=current(state);
    check(exact(o.receipt,receipt)&&o.verifiedEventId===eventId&&o.handoff?.id===handoffId);
    return o;
  }
  if(action==='settle'){
    await update(state=>{
      const o=current(state);
      if(o.receipt){confirmed(state);return false;}
      check(!o.verifiedEventId&&!o.handoff);
      o.receipt=receipt;
      o.verifiedEventId=eventId;
      o.handoff={id:handoffId};
    });
    confirmed(await read());
    return {status:'SYNTHETIC_SETTLEMENT_RECORDED',receiptId,handoffId};
  }
  check(action==='handoff'&&input.handoffId===handoffId&&portalSlug);
  const projectId='proj-syn-close-'+handoffId.slice(0,40);
  const expected={...evidence,closeHandoffId:handoffId,closeReceiptId:receiptId,scope:'sandbox-only'};
  const before=confirmed(await read());
  check(!before.projectId||before.projectId===projectId);
  if(!await store.getProject(projectId,context)){
    check(!before.projectId);
    confirmed(await read());
    await store.createProject({...context,projectId,portalSlug,state:expected});
  }
  const p=await store.getProject(projectId,context);
  check(p?.projectId===projectId&&p.organizationId===context.organizationId&&p.portalSlug===portalSlug&&
    p.revision===1&&p.status==='ACTIVE'&&p.state?.synthetic===true&&exact(p.state,expected));
  await update(state=>{
    const o=confirmed(state);
    if(o.projectId===projectId)return false;
    check(!o.projectId);
    o.projectId=projectId;
  });
  check(confirmed(await read()).projectId===projectId);
  return {status:'SYNTHETIC_PROJECT_VERIFIED',projectId,receiptId,handoffId};
}
