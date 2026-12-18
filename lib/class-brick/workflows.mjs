// Experimental server-side domain helpers. No routes, external calls, live pricing or real data.
export function prepareIntake(input,approvedCourseIds) {
  const fail=m=>{throw new Error(m)};
  if(!input||typeof input!=="object"||Array.isArray(input)||!Array.isArray(approvedCourseIds))fail("Invalid intake");
  if(!["individual","institutional"].includes(input.kind)||input.consent!==true)fail("Valid pathway and consent required");
  const common=["kind","consent","name","email","courseIds","goals","preferredDates","delivery","accessibility"];
  const individual=["experience"];
  const institution=["organization","participants","audience","challenges","budgetRange","reporting","customization"];
  const allowed=new Set([...common,...(input.kind==="individual"?individual:institution)]);
  if(Object.keys(input).some(k=>!allowed.has(k)))fail("Unexpected intake field");
  function field(k,max,required=false){
    const v=input[k];
    if(v===undefined||v===null||v===""){if(required)fail("Required field: "+k);return undefined}
    if(typeof v!=="string"||v.length>max||!v.trim()||/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(v))fail("Invalid field: "+k);
    return v.trim();
  }
  const name=field("name",100,true),email=field("email",254,true).toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail("Invalid email");
  if(!Array.isArray(input.courseIds)||input.courseIds.length>20||new Set(input.courseIds).size!==input.courseIds.length||input.courseIds.some(x=>typeof x!=="string"||!approvedCourseIds.includes(x)))fail("Course selection invalid");
  if(input.kind==="individual"&&input.courseIds.length===0)fail("Individual course selection required");
  if(!["virtual","in-person","hybrid","undecided"].includes(input.delivery))fail("Invalid delivery");
  const result={kind:input.kind,consent:true,name,email,courseIds:[...input.courseIds],goals:field("goals",1500,true),preferredDates:field("preferredDates",200),delivery:input.delivery,accessibility:field("accessibility",300),reviewRequired:true,status:"draft"};
  if(input.kind==="individual")result.experience=field("experience",500);
  else {
    if(!Number.isSafeInteger(input.participants)||input.participants<1||input.participants>10000)fail("Invalid group size");
    Object.assign(result,{organization:field("organization",150,true),participants:input.participants,audience:field("audience",500,true),challenges:field("challenges",1000),budgetRange:field("budgetRange",100),reporting:field("reporting",500),customization:field("customization",1000)});
  }
  return result;
}

export function draftCommercialQuote(config,request) {
  const fail=m=>{throw Error(m)};
  if(!config||config.status!=="approved"||typeof config.version!=="string"||!config.version||!Array.isArray(config.offers))fail("Approved price configuration required");
  if(!request||typeof request.offerId!=="string"||!Number.isSafeInteger(request.quantity)||request.quantity<1||request.quantity>10000)fail("Invalid quote request");
  const matching=config.offers.filter(x=>x.id===request.offerId);
  if(matching.length!==1)fail("Unique approved offer required");
  const offer=matching[0];
  if(offer.status!=="approved"||!/^[a-z]{3}$/.test(offer.currency)||!Number.isSafeInteger(offer.unitAmount)||offer.unitAmount<0||!Number.isSafeInteger(offer.maxQuantity)||request.quantity>offer.maxQuantity)fail("Offer not approved or outside limits");
  const subtotal=offer.unitAmount*request.quantity;
  if(!Number.isSafeInteger(subtotal))fail("Amount overflow");
  // All adjustments and payment terms remain human-reviewed; no public price or checkout is emitted.
  return {offerId:offer.id,configVersion:config.version,currency:offer.currency,quantity:request.quantity,subtotal,status:"draft",reviewRequired:true,paymentEnabled:false};
}

export function summarizeOutcomeEvidence(records) {
  const fail=m=>{throw Error(m)};
  if(!Array.isArray(records)||records.length>10000)fail("Invalid evidence list");
  const categories=["self-reported-confidence","demonstrated-knowledge","demonstrated-competency","observed-behavior","organizational-outcome"];
  const periods=["baseline","post-class","30-day","60-day","90-day"];
  const seen=new Set(),groups=new Map();
  for(const r of records){
    if(!r||typeof r.recordId!=="string"||!r.recordId||seen.has(r.recordId)||!categories.includes(r.category)||!periods.includes(r.period)||!["synthetic","observed"].includes(r.provenance)||typeof r.metric!=="string"||!r.metric.trim()||r.metric.length>100||typeof r.sourceRef!=="string"||!r.sourceRef.trim()||r.sourceRef.length>200)fail("Invalid or duplicate evidence record");
    seen.add(r.recordId);
    if(typeof r.value!=="number"||!Number.isFinite(r.value)||typeof r.unit!=="string"||!r.unit.trim()||r.unit.length>40)fail("Invalid measurement");
    if(r.unit==="percent"&&(r.value<0||r.value>100))fail("Invalid percent");
    if(r.unit==="confidence-1-to-5"&&(r.value<1||r.value>5||!Number.isInteger(r.value)))fail("Invalid confidence scale");
    const k=JSON.stringify([r.category,r.period,r.provenance,r.metric,r.unit]);
    if(!groups.has(k))groups.set(k,{category:r.category,period:r.period,provenance:r.provenance,metric:r.metric,unit:r.unit,count:0,sum:0});
    const g=groups.get(k);g.count++;g.sum+=r.value;if(!Number.isFinite(g.sum))fail("Measurement overflow");
  }
  return {recordCount:records.length,containsSynthetic:records.some(r=>r.provenance==="synthetic"),groups:[...groups.values()].map(({sum,...g})=>({...g,mean:sum/g.count})),interpretation:"Descriptive evidence only. Categories and synthetic observations remain separate; no causal or accreditation claim."};
}

export function createOptimisticTransaction({read,compareAndSwap,maxAttempts=4}) {
  if(typeof read!=="function"||typeof compareAndSwap!=="function"||!Number.isInteger(maxAttempts)||maxAttempts<1||maxAttempts>10)throw Error("Trusted persistence adapter required");
  const valid=(s,t)=>s&&s.version===1&&s.organizationId===t.organizationId&&s.portalSlug===t.portalSlug&&Array.isArray(s.courses)&&Array.isArray(s.enrollments);
  return async (scope,operation)=>{
    if(typeof scope?.organizationId!=="string"||!/^rec[a-zA-Z0-9]+$/.test(scope.organizationId)||typeof scope?.portalSlug!=="string"||!scope.portalSlug||typeof operation!=="function")throw Error("Invalid scope");
    for(let i=0;i<maxAttempts;i++){
      const prior=await read(scope);
      if(!prior||!Number.isSafeInteger(prior.revision)||prior.revision<0||prior.revision===Number.MAX_SAFE_INTEGER||!valid(prior.state,scope))throw Error("Missing or invalid persisted tenant state");
      const state=JSON.parse(JSON.stringify(prior.state));
      // Operation may be replayed: no payments, email, external side effects, or non-deterministic IDs.
      const result=await operation(state);
      if(!valid(state,scope))throw Error("Mutation changed tenant or state format");
      if(JSON.stringify(state)===JSON.stringify(prior.state))return result;
      const committed=await compareAndSwap(scope,prior.revision,state);
      if(committed===true)return result;
      if(committed!==false)throw Error("Unexpected transaction response");
    }
    throw Error("Concurrent update; retry required");
  };
}
