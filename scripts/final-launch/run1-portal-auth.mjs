// Normal EA email OTP login to the two designated synthetic portal accounts.
// The public repository and CI logs never receive OTPs, passwords, tokens or cookies.
// A private, exact sandbox record exchanges only an ephemeral public key and encrypted OTPs.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {generateKeyPairSync,privateDecrypt,constants,randomUUID,createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {admissible} from './protected-preflight.mjs';
import {pins,routePath,routes,checkBuild,checkView} from './hosted-observations.mjs';
import {save} from '../../lib/ea-principal/closure.mjs';
const r=pins(JSON.parse(readFileSync('config/closure/ea-646.json','utf8')));
const env=process.env,report={scope:'run1-authenticated-synthetic-portal-observations',release:r,run:env.GITHUB_RUN_ID,trace:randomUUID(),startedAt:new Date().toISOString(),tenants:[],certificationCredit:0,productionAuthorized:false};
const checkpoint=()=>save('artifacts/ea-646/run1-portal-auth.json',report);
checkpoint();
const base='https://api.airtable.com/v0/appS4r4NJnH5rntzg/';
const exchange='tblHG3kJj9sjwZ0LV/recZljGYFG8Em4k51';
const fields={key:'fldSz61DWuaBlKnSz',payload:'fldtMXpHq082WpkfJ'};
const fixtures={alpha:{client:'recDIwBhDj0Wgf7u9',org:'recut3yovoStwkHxC'},beta:{client:'recJOz7cuNalllah2',org:'rec4h536hDSt8eqtD'}};
let phase='scope',opened=false,browser;const contexts=new Map();
const bridge=(value)=>({fields:{[fields.payload]:JSON.stringify(value)}});
const at=async(path,body)=>{
 const res=await fetch(base+path+(body?'':'?returnFieldsByFieldId=true'),{method:body?'PATCH':'GET',headers:{Authorization:'Bearer '+env.AIRTABLE_API_KEY,'Content-Type':'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000),...(body?{body:JSON.stringify(body)}:{})});
 if(!res.ok)throw Error('AIRTABLE_HTTP_'+res.status);
 return await res.json();
};
const url=path=>{const u=new URL(path,r.origin);assert.equal(u.origin,r.origin);return u.href};
const protectedHeaders={'x-vercel-protection-bypass':env.VERCEL_AUTOMATION_BYPASS_SECRET};
const request=async(c,path,data)=>{
 const res=await c.request.fetch(url(path),{method:data?'POST':'GET',headers:{...protectedHeaders,accept:'application/json',...(data?{origin:r.origin,'content-type':'application/json'}:{})},...(data?{data}:{}),maxRedirects:0,timeout:20000});
 try{return {status:res.status(),value:/^application\/json\b/i.test(res.headers()['content-type']??'')?await res.json():null}}finally{await res.dispose()}
};
try{
 assert(admissible(r,env));
 if(!env.AIRTABLE_API_KEY)throw Error('EXISTING_CI_AIRTABLE_CREDENTIAL_ABSENT');
 const prior=JSON.parse(readFileSync('artifacts/ea-646/protected-preflight.json','utf8'));assert.deepEqual(prior.release,r);
 assert(prior.observations.some(x=>x.name==='stripe-and-airtable-sandbox'&&x.outcome==='OBSERVED_PASS'&&x.isolatedStore===true&&x.credentialScopeVerified===true));
 phase='private-exchange';
 const record=await at(exchange);assert.equal(record.id,'recZljGYFG8Em4k51');assert.equal(record.fields[fields.key],'ea-run1-auth-exchange-20261214');
 const initial=JSON.parse(record.fields[fields.payload]);assert(['ready','closed'].includes(initial.state));
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const publicPem=publicKey.export({format:'pem',type:'spki'}).toString();const nonce=randomUUID();
 const {chromium}=await import(pathToFileURL(env.EA_RUN1_BROWSER).href);
 browser=await chromium.launch({channel:'chrome',headless:true});
 const pending={};const challenges={};
 phase='normal-login-challenge';
 for(const [tenant,f] of Object.entries(fixtures)){
  const row={tenant,org:f.org,challengeStatus:null,sessionVerified:false,routes:[]};report.tenants.push(row);checkpoint();
  const client=await at('tblydWAVMX5pLbcEr/'+f.client);
  const email=client.fields.fldbKfw1ClGx8p0Ir;
  assert.equal(client.fields.fld5vU7PcNMcsOD5N,'ea-factory-preview-'+tenant);assert.equal(client.fields.fldrfzHFCLxmtqkwT,'Active');
  assert(typeof email==='string'&&email.endsWith('+ea-'+tenant+'@outlook.com'));
  const c=await browser.newContext({serviceWorkers:'block'});contexts.set(tenant,c);
  const build=await request(c,'/api/ops/build-info');assert.equal(build.status,200);assert(checkBuild(build.value,r));
  const startedAt=new Date().toISOString();
  const start=await request(c,'/api/auth/magic-link',{email,realm:'portal',next:routePath(tenant,'dashboard')});
  row.challengeStatus=start.status;checkpoint();
  assert(start.status===200&&start.value?.mode==='otp'&&start.value?.ok===true&&typeof start.value.pendingToken==='string');
  pending[tenant]=start.value.pendingToken;challenges[tenant]={startedAt};
 }
 phase='await-encrypted-email-codes';
 const challenge={version:1,state:'awaiting',run:env.GITHUB_RUN_ID,nonce,publicPem,expiresAt:new Date(Date.now()+240000).toISOString(),challenges};
 await at(exchange,bridge(challenge));opened=true;console.log('EA_RUN1_NORMAL_EMAIL_CHALLENGES_READY');
 let reply=null;
 for(let i=0;i<60;i++){
  const x=JSON.parse((await at(exchange)).fields[fields.payload]);
  if(x.state==='response'&&x.run===challenge.run&&x.nonce===nonce){reply=x;break}
  await delay(4000);
 }
 if(!reply)throw Error('PRIVATE_EXCHANGE_TIMED_OUT');
 assert(typeof reply.ciphertext==='string'&&reply.ciphertext.length<=512);
 const clear=JSON.parse(privateDecrypt({key:privateKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},Buffer.from(reply.ciphertext,'base64')).toString('utf8'));
 assert.equal(clear.nonce,nonce);
 assert(/^\d{6}$/.test(clear.alpha)&&/^\d{6}$/.test(clear.beta));
 await at(exchange,bridge({version:1,state:'closed',run:env.GITHUB_RUN_ID,nonce}));opened=false;
 phase='verify-real-portal-sessions';
 for(const row of report.tenants){
  const c=contexts.get(row.tenant);const verify=await request(c,'/api/auth/verify-2fa',{pendingToken:pending[row.tenant],code:clear[row.tenant]});
  row.verificationStatus=verify.status;checkpoint();
  const who=await request(c,'/api/auth/whoami');const s=who.value?.session;
  row.sessionVerified=verify.status===200&&verify.value?.ok===true&&who.status===200&&who.value?.authenticated===true&&s?.realm==='portal'&&s.orgId===row.org&&s.slug==='ea-factory-preview-'+row.tenant&&s.role==='owner';
  checkpoint();assert(row.sessionVerified);
 }
 phase='authenticated-route-render';
 await Promise.all(report.tenants.map(async row=>{
  const c=contexts.get(row.tenant),t=row.tenant,other=t==='alpha'?'beta':'alpha';
  const denied=await c.request.get(url(routePath(other,'dashboard')),{headers:protectedHeaders,maxRedirects:0,timeout:15000});
  row.crossTenantDenied=[401,403,404].includes(denied.status())||([301,302,303,307,308].includes(denied.status())&&String(denied.headers().location??'').includes('/portal/login'));await denied.dispose();checkpoint();
  await c.route('**/*',async route=>{
   const q=route.request();if(new URL(q.url()).origin!==r.origin||!['GET','HEAD'].includes(q.method())){await route.abort();return}
   try{const resp=await route.fetch({headers:{...await q.allHeaders(),...protectedHeaders},maxRedirects:0,timeout:15000});try{await route.fulfill({response:resp})}finally{await resp.dispose()}}catch{await route.abort().catch(()=>{})}
  });
  const ids=Object.keys(routes);
  for(let i=0;i<ids.length;i+=3){
   await Promise.all(ids.slice(i,i+3).map(async id=>{
    const item={module:id,views:[],trace:randomUUID()};row.routes.push(item);checkpoint();const page=await c.newPage();
    try{for(const width of [390,1440]){
     let errors=0;const onError=()=>errors++;page.on('pageerror',onError);
     let v={width,status:null,exactPath:false,mainVisible:false,markerMatched:false,scrollWidth:null,pageErrors:0};
     try{await page.setViewportSize({width,height:900});const path=routePath(t,id),response=await page.goto(url(path),{waitUntil:'domcontentloaded',timeout:18000});v.status=response?.status()??null;v.exactPath=page.url()===url(path);
      if(v.status===200&&v.exactPath){const main=page.locator('main').first();await main.waitFor({state:'visible',timeout:5000});Object.assign(v,await main.evaluate((el,marker)=>({mainVisible:el.getBoundingClientRect().width>0&&el.getBoundingClientRect().height>0,markerMatched:new RegExp(marker,'i').test(el.innerText),width:innerWidth,scrollWidth:document.documentElement.scrollWidth}),routes[id][2]));}
     }catch{}finally{v.pageErrors=errors;page.off('pageerror',onError)}
     item.views.push({...v,pass:checkView(id,v,width)});checkpoint();
    }}finally{await page.close()}
   }));
  }
 }));
 phase='complete';
}catch(e){report.blocker=phase;report.reason=typeof e?.message==='string'&&/^(AIRTABLE_HTTP_\d+|EXISTING_CI_AIRTABLE_CREDENTIAL_ABSENT|PRIVATE_EXCHANGE_TIMED_OUT)$/.test(e.message)?e.message:'EXACT_CHECK_FAILED';}
finally{if(opened)try{await at(exchange,bridge({version:1,state:'closed',run:env.GITHUB_RUN_ID}))}catch{};await browser?.close().catch(()=>{});report.finishedAt=new Date().toISOString();report.moduleLifecycleVerified=false;checkpoint();console.log(JSON.stringify({phase,blocker:report.blocker??null,reason:report.reason??null,tenants:report.tenants.map(t=>({tenant:t.tenant,challengeStatus:t.challengeStatus,verificationStatus:t.verificationStatus,sessionVerified:t.sessionVerified,crossTenantDenied:t.crossTenantDenied,rendered:t.routes.filter(x=>x.views.length===2&&x.views.every(v=>v.pass)).length,failed:t.routes.filter(x=>x.views.length!==2||x.views.some(v=>!v.pass)).map(x=>({module:x.module,views:x.views.map(v=>({width:v.width,status:v.status,mainVisible:v.mainVisible,markerMatched:v.markerMatched,scrollWidth:v.scrollWidth,exactPath:v.exactPath,pageErrors:v.pageErrors}))}))})),certificationCredit:0}));}
if(report.blocker||report.tenants.length!==2||report.tenants.some(t=>!t.sessionVerified||!t.crossTenantDenied||t.routes.length!==23||t.routes.some(x=>x.views.length!==2||x.views.some(v=>!v.pass))))process.exitCode=2;
