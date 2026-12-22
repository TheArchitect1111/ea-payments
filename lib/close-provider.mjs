import {runRoutine,recordRoutineSettlement} from './close-routine.mjs';
import {readCloseCommissioning} from './close-commissioning.mjs';
import {reconcileCloseTestSettlement} from './close-settlement-reconciliation.mjs';

function check(ok,code='CLOSE_PROVIDER_MISMATCH'){
  if(!ok) throw Object.assign(new Error(code),{code,status:409});
}
const sessionId=/^cs_test_[a-zA-Z0-9]+$/;
const eventTypes=['checkout.session.completed','checkout.session.async_payment_succeeded'];

export async function runCloseProvider(args){
  return executeProvider(args,null);
}
export async function runAutomatedClose(args){
  return runRoutine(args,executeProvider);
}
async function executeProvider({scope,approvedAccount,read,update,input,stripe,secret,factory},routine){
  const {proposalId,action}=input;
  check(scope.actorId===scope.preparerId,'CLOSE_PREPARER_REQUIRED');
  function load(state){
    if(routine)return routine.load(state);
    const v=readCloseCommissioning({scope,approvedAccount,proposalId,state});
    check(v.status==='APPROVED_SYNTHETIC_ORDER','CLOSE_APPROVED_ORDER_REQUIRED');
    const rows=state.proposalPublisherRehearsals.filter(r=>r.id===proposalId);
    check(rows.length===1,'CLOSE_AMBIGUOUS_ORDER');
    return {v:{...v,bindingId:v.agreementReceiptId},o:rows[0].closeTestOrder};
  }
  const {v,o}=load(await read());
  const t=v.terms;
  const exact=state=>{
    const current=load(state);
    check(current.v.bindingId===v.bindingId,'CLOSE_ORDER_CHANGED');
    return current.o;
  };
  const account=await stripe.accounts.retrieve(null);
  routine?.active();
  check(account.id===approvedAccount,'CLOSE_ACCOUNT_MISMATCH');
  // Avoid triggering legacy proposal dispatch. Normalize only after provider readback.
  const metadata={closeTenant:t.tenantId,closeProposal:proposalId,closeRecord:t.recordId,
    closeRevision:t.proposalSha256,...(routine?{closeAutomation:routine.id}:{closeAgreement:v.agreementReceiptId}),closeStage:'deposit'};
  function validate(s){
    check(sessionId.test(s?.id)&&s.livemode===false&&s.mode==='payment'&&s.amount_total===t.totalCents&&
      s.currency===t.currency&&Object.entries(metadata).every(([k,val])=>s.metadata?.[k]===val));
    if(routine)check(s.expires_at===routine.expires,'CLOSE_SESSION_EXPIRY_MISMATCH');
    return s;
  }
  if(action==='bind'){
    let id=o.sessions.deposit;
    if(!id){
      if(routine)check(routine.expires-Math.floor(Date.now()/1000)>=1830,'CLOSE_SESSION_WINDOW_TOO_SHORT');
      // Reserve the attempt before IO. Never retry beyond Stripe's idempotency retention.
      if(!o.bindingStartedAt)await update(state=>{
        const order=exact(state);
        if(order.bindingStartedAt||order.sessions.deposit)return false;
        check(!order.receipts&&!order.receipt&&!order.handoff);
        order.bindingStartedAt=Date.now();
      });
      const reserved=exact(await read());
      id=reserved.sessions.deposit;
      if(!id){
        const age=Date.now()-reserved.bindingStartedAt;
        check(Number.isSafeInteger(reserved.bindingStartedAt)&&age>=0&&age<23*3600000,'CLOSE_BINDING_WINDOW_EXPIRED');
        routine?.active();
        const result=validate(await stripe.checkout.sessions.create({
          ...(routine?{expires_at:routine.expires}:{}),
          mode:'payment',payment_method_types:['card'],metadata,
          line_items:[{quantity:1,price_data:{currency:t.currency,unit_amount:t.totalCents,
            product_data:{name:'EA synthetic website rehearsal'}}}],
          success_url:'https://'+scope.host+'/',cancel_url:'https://'+scope.host+'/'
        },{idempotencyKey:'close-'+v.bindingId}));
        id=result.id;
        await update(state=>{
          const order=exact(state);
          check(order.bindingStartedAt===reserved.bindingStartedAt);
          if(order.sessions.deposit===id)return false;
          check(!order.sessions.deposit&&!order.receipts&&!order.handoff,'CLOSE_BINDING_CONFLICT');
          order.sessions.deposit=id;
        });
      }
    }
    check(sessionId.test(id)&&exact(await read()).sessions.deposit===id,'CLOSE_BINDING_READBACK_FAILED');
    const s=validate(await stripe.checkout.sessions.retrieve(id));
    check(s.id===id&&s.status==='open'&&s.payment_status==='unpaid'&&
      /^https:\/\/checkout\.stripe\.com\//.test(s.url),'CLOSE_CHECKOUT_UNAVAILABLE');
    return {status:'BOUND_TEST_SESSION',checkoutUrl:s.url};
  }

  const id=o.sessions.deposit;
  check(sessionId.test(id),'CLOSE_BOUND_SESSION_REQUIRED');
  let eventId=o.verifiedEventId;
  function matchEvent(e){
    check(e?.livemode===false&&eventTypes.includes(e.type)&&(!e.account||e.account===approvedAccount)&&
      e.data?.object?.id===id&&e.data.object.payment_status==='paid'&&/^evt_[A-Za-z0-9]+$/.test(e.id),
      'CLOSE_EVENT_MISMATCH');
  }
  if(action==='settle'){
    check(secret?.startsWith('whsec_'),'CLOSE_SIGNING_CONFIGURATION_REQUIRED');
    const signed=stripe.webhooks.constructEvent(input.payload,input.signature,secret);
    matchEvent(signed);
    check(Math.abs(Date.now()/1000-Number(input.signature.match(/(?:^|,)t=(\d+)/)?.[1]))<=300);
    eventId=signed.id;
  }else check(action==='handoff'&&eventId&&o.handoff?.id===input.handoffId,'CLOSE_VERIFIED_HANDOFF_REQUIRED');
  const event=await stripe.events.retrieve(eventId);
  matchEvent(event);
  check(event.id===eventId);
  const s=validate(await stripe.checkout.sessions.retrieve(id,{expand:['payment_intent.latest_charge']}));
  const p=s.payment_intent,c=p?.latest_charge;
  check(s.id===id&&p?.id&&event.data.object.payment_intent===p.id&&p.livemode===false&&
    p.status==='succeeded'&&p.amount_received===t.totalCents&&p.currency===t.currency&&
    c?.livemode===false&&c.payment_intent===p.id&&c.paid===true&&c.captured===true&&c.disputed===false&&
    c.refunded===false&&c.amount_refunded===0&&c.amount_captured===t.totalCents&&c.currency===t.currency,
    'CLOSE_CHARGE_NOT_CLEAR');
  const session={...s,payment_intent:p.id,metadata:{tenantId:t.tenantId,proposalId,airtableRecordId:t.recordId,
    revisionSha256:t.proposalSha256,paymentStage:'deposit'}};
  if(routine)return recordRoutineSettlement({routine,session,eventId,action,input});
  const receipt=await reconcileCloseTestSettlement({scope,proposalId,stage:'deposit',
    read:async()=>{const state=await read();check(exact(state).sessions.deposit===id);return state;},
    update:fn=>update(state=>{
      const order=exact(state);
      check(order.sessions.deposit===id&&(!order.verifiedEventId||order.verifiedEventId===eventId));
      const result=fn(state);
      if(result===false)return false;
      check(action==='settle');
      exact(state).verifiedEventId=eventId;
    }),
    loadVerifiedSession:async()=>({accountId:account.id,eventVerified:true,session})});
  const observed=exact(await read());
  check(observed.verifiedEventId===eventId&&observed.handoff?.id===receipt.handoffId&&
    observed.receipts?.deposit?.id===receipt.receiptId&&observed.receipts.deposit.revoked===false);
  if(action==='settle')return receipt;
  check(receipt.handoffId===input.handoffId);
  return factory(receipt,exact);
}

export async function transferCloseProject({read,exact,receipt,context,portalSlug,store,queue,projectIdFor,seedFor}){
  const {handoffId,receiptId}=receipt;
  const brief={client:'EA synthetic website rehearsal',goal:'Show a responsible owner at handoff.',
    deliverable:'Website routing guide',notes:'EA Close synthetic '+handoffId};
  function settled(state){
    const order=exact(state);
    check(order.tenantId===context.organizationId&&order.handoff?.id===handoffId&&
      order.receipts?.deposit?.id===receiptId&&order.receipts.deposit.revoked===false&&
      order.handoff.settlementReceiptId===receiptId&&portalSlug);
    return order;
  }
  const initial=await read();
  if(!settled(initial).factoryLaunchId){
    await queue(brief,(state,id)=>{
      const order=settled(state);
      check(!order.factoryLaunchId&&!state.launches.some(l=>l.notes===brief.notes),'CLOSE_LAUNCH_CONFLICT');
      order.factoryLaunchId=id;
    });
  }
  function bound(state){
    const order=settled(state);
    const matches=state.launches.filter(l=>l.notes===brief.notes);
    const launch=matches[0];
    check(matches.length===1&&launch.id===order.factoryLaunchId&&!launch.storefrontOrderId&&
      Object.entries(brief).every(([k,v])=>launch[k]===v),'CLOSE_LAUNCH_READBACK_FAILED');
    return launch;
  }
  const current=bound(await read());
  if(current.status==='under-review'&&current.approvalRecord?.status==='queued')
    return {status:'PENDING_FACTORY_APPROVAL',launchId:current.id,handoffId,receiptId};
  function authorized(state){
    const l=bound(state),a=l?.approvalRecord;
    check(l.status==='approved'&&a?.status==='approved'&&
      a.launchId===l.id&&a.id&&state.approvals.some(x=>x.id===a.id&&x.launchId===l.id&&x.status==='approved'),
      'CLOSE_APPROVED_LAUNCH_REQUIRED');
    return l;
  }
  const launch=authorized(await read()),projectId=projectIdFor(launch.id);
  const link={eacpLaunchId:launch.id,closeHandoffId:handoffId,closeReceiptId:receiptId,
    closeApprovalId:launch.approvalRecord.id,deliveryEnabled:false,fulfillmentAuthorized:false};
  // This is a non-authorizing synthetic commissioning baseline, not the Factory
  // pipeline status and not an outbound notification or acceptance queue.
  const closeLifecycle={version:1,scope:'SYNTHETIC_PREVIEW_ONLY',launchId:launch.id,
    approvalId:link.closeApprovalId,settlementReceiptId:receiptId,handoffId,
    phase:'KICKOFF_PENDING',kickoff:'UNSCHEDULED',delivery:'NOT_DELIVERED',
    acceptance:'NOT_ACCEPTED',closeout:'OPEN',notifications:'NOT_QUEUED'};
  const existing=await store.getProject(projectId,context);
  if(!existing){
    try {
      await store.createProject({...context,projectId,portalSlug,state:{...seedFor(launch),...link,closeLifecycle}});
    } catch(error) {
      // The canonical Preview store maps a unique-key race to this exact error.
      // A conflict is never success by itself: the tenant/project/receipt and
      // lifecycle readback checks below must still verify the winning write.
      if(error?.name!=='FactoryPreviewStoreError'||error.status!==409||
         error.message!=='Preview project already exists in this organization.')throw error;
    }
  }
  const project=await store.getProject(projectId,context);
  const after=authorized(await read());
  check(after.id===launch.id&&after.approvalRecord.id===link.closeApprovalId&&project?.projectId===projectId&&
    project.organizationId===context.organizationId&&project.portalSlug===portalSlug&&project.status==='ACTIVE'&&
    project.revision>=1&&project.state?.synthetic===true&&Object.entries(link).every(([k,val])=>project.state[k]===val),
    'CLOSE_FACTORY_READBACK_FAILED');
  const observed=project.state.closeLifecycle;
  if(!existing||observed!==undefined){
    check(observed&&Object.getPrototypeOf(observed)===Object.prototype&&
      Object.keys(observed).length===Object.keys(closeLifecycle).length&&
      Object.entries(closeLifecycle).every(([k,val])=>observed[k]===val),
      'CLOSE_LIFECYCLE_BASELINE_READBACK_FAILED');
  }
  return {status:'PREVIEW_PROJECT_VERIFIED',projectId,handoffId,receiptId,
    lifecycle:observed===undefined?'LEGACY_BASELINE_NOT_RECORDED':'SYNTHETIC_BASELINE_VERIFIED',
    nextAction:observed===undefined?null:'SYNTHETIC_KICKOFF_PENDING',
    deliveryEnabled:false,fulfillmentAuthorized:false};
}
