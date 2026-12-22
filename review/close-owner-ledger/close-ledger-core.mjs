// Review-only independent reservation ledger. No signing, checkout, customer data,
// or deployment activation capability. All authority is externally configured.
const TEAM='the-architects-projects-cc813778', OWNER='team_s7mlAoJkDCQYaXiSC8nYDNIX';
const PROJECT='ea-payments', PROJECT_ID='prj_u7zAr2vz8bLLC4s77xlU5FnB8VTM';
const ISS='https://oidc.vercel.com/'+TEAM, AUD='https://vercel.com/'+TEAM;
const JWKS=ISS+'/.well-known/jwks';
const REPO='TheArchitect1111/ea-payments', BRANCH='ea/close-settlement-rehearsal-20261221';
const KIND='ea-close-routine-synthetic-v1';
const hex=/^[a-f0-9]{64}$/, id=/^[a-f0-9]{32}$/;
const enc=new TextEncoder(), dec=new TextDecoder('utf-8',{fatal:true});
const deny=(reason='DENIED')=>{throw new Error(reason)};
const must=(ok,reason)=>{if(!ok)deny(reason)};
const b64=v=>{
 must(typeof v==='string'&&v.length<=20000&&/^[A-Za-z0-9_-]+$/.test(v),'ENCODING');
 const bytes=Uint8Array.from(atob(v.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
 const canonical=btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
 must(v===canonical,'NONCANONICAL_ENCODING');return bytes;
};
const sha=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',typeof v==='string'?enc.encode(v):v)),b=>b.toString(16).padStart(2,'0')).join('');
const keys=(v,a)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join()===a.slice().sort().join();
const same=(a,b)=>a&&b&&Object.keys(a).length===Object.keys(b).length&&Object.entries(a).every(([k,v])=>Array.isArray(v)?JSON.stringify(v)===JSON.stringify(b[k]):v===b[k]);
const nowSeconds=()=>Math.floor(Date.now()/1000);
const RELEASE_FIELDS=['repository','branch','commitSha','deploymentId','deploymentUrl'];
const GRANT_FIELDS=['kind','mandateDigest','policyDigest','operationsDigest','release','operatorHash','testAccountId','issued','expires','requestIds'];
export function parseConfig(env,allowDisabled=false){
 must((allowDisabled||env.EA_CLOSE_LEDGER_ENABLED==='1')&&typeof env.EA_CLOSE_LEDGER_OWNER_CONFIG==='string','DISABLED');
 const c=JSON.parse(env.EA_CLOSE_LEDGER_OWNER_CONFIG);
 must(keys(c,['scope','mandateDigest','policyDigest','operationsDigest','commitment','release','operatorHash','testAccountId','requestIds','issuerSpki','issuerFingerprint','independentAcceptanceDigest'])&&
 c.scope==='SYNTHETIC_TEST_ONLY'&&[c.mandateDigest,c.policyDigest,c.operationsDigest,c.commitment,c.operatorHash,c.issuerFingerprint,c.independentAcceptanceDigest].every(v=>typeof v==='string'&&hex.test(v))&&
 keys(c.release,RELEASE_FIELDS)&&c.release.repository===REPO&&c.release.branch===BRANCH&&/^[a-f0-9]{40}$/.test(c.release.commitSha)&&/^dpl_[A-Za-z0-9]+$/.test(c.release.deploymentId)&&
 /^https:\/\/ea-payments-[a-z0-9]+-the-architects-projects-cc813778\.vercel\.app$/.test(c.release.deploymentUrl)&&
 /^acct_[A-Za-z0-9]+$/.test(c.testAccountId)&&Array.isArray(c.requestIds)&&c.requestIds.length>=1&&c.requestIds.length<=3&&c.requestIds.every(v=>id.test(v))&&new Set(c.requestIds).size===c.requestIds.length,'CONFIG_INVALID');
 return c;
}
export async function verifyOidc(token,expectedDeployment,{fetcher=fetch,now=nowSeconds()}={}){
 must(typeof token==='string'&&token.length<16000,'OIDC_MISSING');
 const parts=token.split('.');must(parts.length===3,'OIDC_FORMAT');
 const header=JSON.parse(dec.decode(b64(parts[0]))), claims=JSON.parse(dec.decode(b64(parts[1])));
 must(header.alg==='RS256'&&header.typ==='JWT'&&typeof header.kid==='string'&&/^[A-Za-z0-9._-]{1,200}$/.test(header.kid)&&!header.jku&&!header.x5u&&!header.crit,'OIDC_HEADER');
 must(claims.iss===ISS&&claims.aud===AUD&&claims.sub==='owner:'+TEAM+':project:'+PROJECT+':environment:preview'&&claims.owner===TEAM&&claims.owner_id===OWNER&&claims.project===PROJECT&&claims.project_id===PROJECT_ID&&
 claims.deployment_id===expectedDeployment&&claims.environment==='preview'&&!claims.custom_environment_id&&
 [claims.iat,claims.nbf,claims.exp].every(Number.isSafeInteger)&&claims.iat<=now+30&&claims.nbf<=now&&claims.exp>now&&claims.exp-claims.iat<=7200,'OIDC_SCOPE');
 const response=await fetcher(JWKS,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
 must(response.ok,'OIDC_KEYS_UNAVAILABLE');const jwks=await response.json();
 const list=(jwks.keys??[]).filter(k=>k.kid===header.kid&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256')&&(!k.use||k.use==='sig'));
 must(list.length===1,'OIDC_KEY');const key=await crypto.subtle.importKey('jwk',list[0],{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
 must(await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,b64(parts[2]),enc.encode(parts[0]+'.'+parts[1])),'OIDC_SIGNATURE');
 return true;
}
export async function verifyGrant(c,envelope,allowExpired=false,now=nowSeconds()){
 must(keys(envelope,['payload','signature']),'GRANT_FORMAT');
 const raw=b64(envelope.payload),sig=b64(envelope.signature);
 must(raw.length<=4096&&sig.length===64,'GRANT_LENGTH');
 const k=b64(c.issuerSpki);must(await sha(k)===c.issuerFingerprint,'ISSUER_PIN');
 const key=await crypto.subtle.importKey('spki',k,'Ed25519',false,['verify']);
 must(await crypto.subtle.verify('Ed25519',key,sig,raw),'GRANT_SIGNATURE');
 const g=JSON.parse(dec.decode(raw));
 must(keys(g,GRANT_FIELDS)&&g.kind===KIND&&[g.issued,g.expires].every(Number.isSafeInteger)&&g.issued<=now&&g.expires>g.issued&&g.expires-g.issued<=3600&&(allowExpired||g.expires>now)&&
 same(g.release,c.release)&&g.mandateDigest===c.mandateDigest&&g.policyDigest===c.policyDigest&&g.operationsDigest===c.operationsDigest&&g.operatorHash===c.operatorHash&&g.testAccountId===c.testAccountId&&JSON.stringify(g.requestIds)===JSON.stringify(c.requestIds),'GRANT_SCOPE');
 const computed=await sha(JSON.stringify([g.kind,g.mandateDigest,g.policyDigest,g.operationsDigest,g.release.repository,g.release.branch,g.release.commitSha,g.operatorHash,g.testAccountId,g.requestIds]));
 must(computed===c.commitment,'COMMITMENT_MISMATCH');return {...g,batch:await sha(raw)};
}
const actions=['bind','settle','handoff'];
// A single namespace record; no API can erase, replace or renew it.
export function transition(previous,c,g,body,now=nowSeconds()){
 must(keys(body,body.phase==='seal'?['phase','action','slot','envelope','evidenceDigest']:['phase','action','slot','envelope'])&&
 ['reserve','seal','revoke','status'].includes(body.phase)&&actions.includes(body.action)&&Number.isInteger(body.slot)&&body.slot>=0&&body.slot<g.requestIds.length,'COMMAND_INVALID');
 const req=g.requestIds[body.slot], index=actions.indexOf(body.action);
 const scope={mandateDigest:c.mandateDigest,commitment:c.commitment,independentAcceptanceDigest:c.independentAcceptanceDigest,batch:g.batch,deploymentId:g.release.deploymentId,expires:g.expires};
 if(!previous)must((body.phase==='reserve'&&body.action==='bind')||body.phase==='revoke','NO_INITIAL_RESERVATION');
 const s=previous?structuredClone(previous):{scope,revoked:false,slots:{}};
 must(same(s.scope,scope),'LEDGER_CANNOT_BE_REPLACED');
 if(body.phase==='revoke'){s.revoked=true;s.revokedAt??=now;return {state:s,result:{status:'REVOKED',requestId:req}}}
 const slot=s.slots[req]??{};
 if(body.phase==='status')return {state:s,result:{status:s.revoked?'REVOKED':'STATUS_ONLY',requestId:req,steps:slot,expires:g.expires}};
 must(!s.revoked&&now<g.expires,'REVOKED_OR_EXPIRED');
 if(body.phase==='reserve'){
   must(!slot[body.action]&&actions.slice(0,index).every(a=>slot[a]?.status==='SEALED'),'DUPLICATE_OR_OUT_OF_ORDER');
   // Persist before any provider invocation. A lost response stays pending;
   // a retry can inspect status but never acquire a second authorization.
   slot[body.action]={status:'RESERVED',reservedAt:now};
 }else{
   must(slot[body.action]?.status==='RESERVED'&&typeof body.evidenceDigest==='string'&&hex.test(body.evidenceDigest),'SEAL_DENIED');
   slot[body.action]={...slot[body.action],status:'SEALED',evidenceDigest:body.evidenceDigest,sealedAt:now};
 }
 s.slots[req]=slot;
 return {state:s,result:{status:slot[body.action].status,requestId:req}};
}
export async function handleLedger(request,env,storage,opts={}){
 try{
  const c=parseConfig(env,true);
  must(request.method==='POST'&&request.headers.get('content-type')?.startsWith('application/json'),'METHOD');
  await verifyOidc(request.headers.get('authorization')?.replace(/^Bearer /,''),c.release.deploymentId,opts);
  const text=await request.text();must(text.length<12000,'BODY_LIMIT');const body=JSON.parse(text);
  must(env.EA_CLOSE_LEDGER_ENABLED==='1'||['revoke','status'].includes(body.phase),'DISABLED');
  const g=await verifyGrant(c,body.envelope,['revoke','status'].includes(body.phase),opts.now??nowSeconds());
  if(opts.checkPolicy&&['reserve','seal'].includes(body.phase))await opts.checkPolicy();
  return await storage.transaction(async tx=>{
   const prior=await tx.get('close-ledger-v1');
   const {state,result}=transition(prior,c,g,body,opts.now??nowSeconds());
   if(body.phase!=='status')await tx.put('close-ledger-v1',state);
   return Response.json({...result,batch:g.batch,commitment:c.commitment,deploymentId:g.release.deploymentId,action:body.action,productionAuthorized:false,commercialAcceptance:false,deliveryEnabled:false},{headers:{'Cache-Control':'no-store'}});
  });
 }catch{return Response.json({error:'CLOSE_LEDGER_HELD',productionAuthorized:false,commercialAcceptance:false,deliveryEnabled:false},{status:403,headers:{'Cache-Control':'no-store'}})}
}

// Explicitly owner-enabled, one-shot issuer. Existing custody key remains
// unusable for grants until the owner pins an independently accepted config.
// No request-supplied mandate, scope, price, actor or deployment is accepted.
export async function handleIssue(request,env,storage,opts={}){
 try{
  const c=parseConfig(env,true);
  must(request.method==='POST'&&request.headers.get('content-type')?.startsWith('application/json'),'METHOD');
  await verifyOidc(request.headers.get('authorization')?.replace(/^Bearer /,''),c.release.deploymentId,opts);
  const text=await request.text();must(text.length<256,'ISSUE_BODY_LIMIT');
  const body=JSON.parse(text);must(keys(body,['purpose'])&&['routine','revoke'].includes(body.purpose),'ISSUE_PURPOSE');
  const now=opts.now??nowSeconds(),revoking=body.purpose==='revoke';
  if(!revoking){
    must(env.EA_CLOSE_LEDGER_ENABLED==='1'&&env.EA_CLOSE_ISSUER_ENABLED==='1','ISSUER_DISABLED');
    if(opts.checkPolicy)await opts.checkPolicy();
  }
  const descriptor={kind:KIND,mandateDigest:c.mandateDigest,policyDigest:c.policyDigest,operationsDigest:c.operationsDigest,release:c.release,
   operatorHash:c.operatorHash,testAccountId:c.testAccountId,requestIds:c.requestIds};
  const computed=await sha(JSON.stringify([descriptor.kind,descriptor.mandateDigest,descriptor.policyDigest,descriptor.operationsDigest,
   descriptor.release.repository,descriptor.release.branch,descriptor.release.commitSha,descriptor.operatorHash,descriptor.testAccountId,descriptor.requestIds]));
  must(computed===c.commitment,'COMMITMENT_MISMATCH');
  const scope={commitment:c.commitment,acceptance:c.independentAcceptanceDigest,deploymentId:c.release.deploymentId,issuerFingerprint:c.issuerFingerprint};
  return await storage.transaction(async tx=>{
    const ledger=await tx.get('close-ledger-v1');
    let record=await tx.get('close-issuer-v1');
    if(record){
      must(same(record.scope,scope),'ISSUER_CANNOT_REPLACE');
      const signed=await verifyGrant(c,record.envelope,revoking,now);
      if(!revoking)must(!ledger?.revoked,'REVOKED');
      const canMirror=!ledger&&!revoking;
      return Response.json({envelope:record.envelope,commitment:c.commitment,deploymentId:c.release.deploymentId,batch:signed.batch,
        mirrorEnrollmentAllowed:canMirror,technicalDecision:'NOT_ISSUED_BY_THIS_ENDPOINT',productionAuthorized:false,deliveryEnabled:false},
        {headers:{'Cache-Control':'no-store'}});
    }
    must(!revoking&&!ledger,'NO_NEW_ISSUANCE');
    must(typeof env.EA_CUSTODY_KEY_V1==='string'&&env.EA_CUSTODY_KEY_V1.length<=2048,'MISSING_CUSTODY');
    const keyData=JSON.parse(env.EA_CUSTODY_KEY_V1);
    const standard=v=>{must(typeof v==='string'&&v.length<=2048&&/^[A-Za-z0-9+/]+={0,2}$/.test(v),'KEY_FORMAT');return Uint8Array.from(atob(v),x=>x.charCodeAt(0))};
    const publicDer=standard(keyData.publicSpki);
    must(await sha(publicDer)===c.issuerFingerprint&&await sha(b64(c.issuerSpki))===c.issuerFingerprint,'ISSUER_PIN');
    const privateKey=await crypto.subtle.importKey('pkcs8',standard(keyData.privatePkcs8),'Ed25519',false,['sign']);
    const grant={...descriptor,issued:now,expires:now+3600};
    const raw=enc.encode(JSON.stringify(grant));
    const encode64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
    const envelope={payload:encode64(raw),signature:encode64(await crypto.subtle.sign('Ed25519',privateKey,raw))};
    const signed=await verifyGrant(c,envelope,false,now);
    record={scope,envelope,issuedAt:now};await tx.put('close-issuer-v1',record);
    return Response.json({envelope,commitment:c.commitment,deploymentId:c.release.deploymentId,batch:signed.batch,
      mirrorEnrollmentAllowed:true,technicalDecision:'NOT_ISSUED_BY_THIS_ENDPOINT',productionAuthorized:false,deliveryEnabled:false},
      {headers:{'Cache-Control':'no-store'}});
  });
 }catch{return Response.json({error:'CLOSE_ISSUER_HELD',productionAuthorized:false,deliveryEnabled:false},{status:403,headers:{'Cache-Control':'no-store'}})}
}
