// Read-only access using the existing, previously authorized Vercel CI credential.
// Never changes protection, creates a share link, establishes EA sessions or charges.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID,createHash} from 'node:crypto';
import {pins,checkBuild} from './hosted-observations.mjs';
import {save,digest} from '../../lib/ea-principal/closure.mjs';
import {retainReadback} from './readback-checkpoint.mjs';
const approvedOrigin='https://ea-payments-mkfdm3dvk-the-architects-projects-cc813778.vercel.app';
const approvedCommit='07e70bc45139262df724f8ec29a38a82de69071a';
const approvedDeployment='dpl_4sCwN1NfWNPGTjtG7gEoqUxyAyXh';
const branch='refs/heads/ea/final-launch-evidence-20261213';
export function admissible(r,env){
 return r.origin===approvedOrigin&&r.commit===approvedCommit&&r.deployment===approvedDeployment&&env.GITHUB_ACTIONS==='true'&&env.GITHUB_REPOSITORY==='TheArchitect1111/ea-payments'&&env.GITHUB_REF===branch&&env.EA_CERTIFICATION_RUN_ENABLED==='true';
}
const boolean=x=>x===true;
const safeId=x=>typeof x==='string'&&/^[a-zA-Z0-9:._-]{1,128}$/.test(x)?x:null;
const jsonType=/^application\/json\b/i;
function digestText(x){return createHash('sha256').update(x).digest('hex')}
export async function observeProtected(r,env,fetcher=fetch,checkpoint=()=>{},readbackCheckpoint=null){
 const report={version:1,scope:'unsigned-protected-readonly-observations',release:r,trace:randomUUID(),startedAt:new Date().toISOString(),observations:[],certificationCredit:0,productionAuthorized:false};
 const saveNow=()=>checkpoint(report);
 const add=(name,path,result)=>{report.observations.push({name,path,at:new Date().toISOString(),...result,certificationCredit:0});saveNow()};
 const finish=()=>{report.finishedAt=new Date().toISOString();report.observationDigest=digest(report.observations);saveNow();return report};
 if(!admissible(r,env)){report.reason='OUTSIDE_EXISTING_AUTHORIZED_CI_SCOPE';return finish()}
 const secret=env.VERCEL_AUTOMATION_BYPASS_SECRET;
 if(typeof secret!=='string'||!secret.trim()){report.reason='EXISTING_AUTOMATION_CREDENTIAL_UNAVAILABLE';return finish()}
 async function read(path,kind='json'){
  // Only the fixed routes defined below, no redirects, no EA cookies or bearer tokens.
  const url=new URL(path,r.origin);assert.equal(url.origin,r.origin);
  try{
   const response=await fetcher(url.href,{method:'GET',headers:{'x-vercel-protection-bypass':secret,accept:kind==='json'?'application/json':'image/svg+xml'},redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(20000)});
   const base={status:response.status,requestId:safeId(response.headers.get('x-vercel-id'))};
   if(response.status>=300&&response.status<400){await response.body?.cancel().catch(()=>{});return {...base,reason:'REDIRECT_NOT_FOLLOWED'}}
   const type=response.headers.get('content-type')??'';
   if(kind==='json'&&!jsonType.test(type)||kind==='svg'&&!/^image\/svg\+xml\b/i.test(type)){await response.body?.cancel().catch(()=>{});return {...base,reason:'UNEXPECTED_CONTENT_TYPE'}}
   try{return {...base,value:kind==='json'?await response.json():await response.text()}}catch{return {...base,reason:'UNREADABLE_RESPONSE'}}
  }catch{return {status:null,requestId:null,reason:'TRANSPORT_UNAVAILABLE'}}
 }
 async function check(name,path,verify,kind='json'){
  const {value,...metadata}=await read(path,kind);
  try{const details=verify(value,metadata.status);const result={...metadata,...details};add(name,path,result);return result}
  catch{const result={...metadata,outcome:'BLOCKED',reason:metadata.reason??'ASSERTION_FAILED'};add(name,path,result);return result}
 }
 let retained=null;
 if(readbackCheckpoint)try{retained=retainReadback(readbackCheckpoint,r)}catch{}
 const identity=retained?.build??await check('exact-preview-build','/api/ops/build-info',(v,s)=>({outcome:s===200&&checkBuild(v,r)?'OBSERVED_PASS':'BLOCKED',identityMatched:checkBuild(v,r)}));
 if(retained)add('exact-preview-build','/api/ops/build-info',identity);
 if(identity.outcome!=='OBSERVED_PASS'){report.reason='EXACT_PREVIEW_NOT_ESTABLISHED';return finish()}
 const jobs=[
  ['factory-storage-readiness','/api/health/factory-preview',(v,s)=>({outcome:s===200&&v?.ready===true&&v.check==='factory-preview-storage'?'OBSERVED_PASS':'BLOCKED',storageReady:boolean(v?.ready)})],
  ['stripe-and-airtable-sandbox','/api/checkout/subscription?diagnostic=stripe-test',(v,s)=>{
   const observed={testKey:boolean(v?.testKey),testApi:boolean(v?.testApi),generalMode:['test','live','unverified'].includes(v?.generalMode)?v.generalMode:'unverified',webhookConfigured:boolean(v?.webhookConfigured),isolatedStore:boolean(v?.isolatedStore),storeAccess:boolean(v?.storeAccess),credentialScopeVerified:boolean(v?.storage?.credentialScopeVerified),checkoutDisabled:v?.certificationCheckoutScope===false};
   const ok=s===200&&observed.testKey&&observed.testApi&&observed.generalMode==='test'&&observed.webhookConfigured&&observed.isolatedStore&&observed.storeAccess&&observed.credentialScopeVerified&&observed.checkoutDisabled;
   return {outcome:ok?'OBSERVED_PASS':'BLOCKED',...observed};
  }],
  ['anonymous-client-session-denial','/api/factory-preview/session',(v,s)=>({outcome:s===401&&v?.error==='Preview sign-in required.'?'OBSERVED_PASS':'BLOCKED',applicationDenied:s===401&&v?.error==='Preview sign-in required.'})],
  ['anonymous-portal-session-denial','/api/auth/whoami',(v,s)=>({outcome:s===401&&v?.authenticated===false?'OBSERVED_PASS':'BLOCKED',applicationDenied:s===401&&v?.authenticated===false})],
  ...['alpha','beta'].map(t=>['anonymous-'+t+'-delivery-denial','/api/portal/ea-factory-preview-'+t+'/factory-projects/'+r.projects[t]+'/delivery',(v,s)=>({outcome:s===401&&v?.error==='Preview MFA sign-in required.'?'OBSERVED_PASS':'BLOCKED',applicationDenied:s===401&&v?.error==='Preview MFA sign-in required.'})]),
  ['synthetic-qr-svg-render','/api/connect/qr?url=https%3A%2F%2Fexample.invalid%2Fea-646&label=EA%20646&format=svg',(v,s)=>{
   const valid=s===200&&typeof v==='string'&&v.length<1048576&&/<svg\b/i.test(v)&&/<path\b|<rect\b/i.test(v);
   return {outcome:valid?'OBSERVED_PASS':'BLOCKED',svgRendered:valid,sha256:valid?digestText(v):null,decoded:false,tenantLifecycle:false};
  },'svg']
 ];
 const remaining=jobs.filter(args=>{
  const t=['alpha','beta'].find(t=>args[0]==='anonymous-'+t+'-delivery-denial');
  if(!t||!retained?.denials[t])return true;
  add(args[0],args[1],retained.denials[t]);return false;
 });
 await Promise.all(remaining.map(args=>check(...args)));
 return finish();
}
async function main(){
 const contract=JSON.parse(readFileSync(new URL('../../config/closure/ea-646.json',import.meta.url),'utf8'));
 const r=pins(contract),out=resolve('artifacts/ea-646/protected-preflight.json');
 let readback=null;try{readback=JSON.parse(readFileSync('artifacts/ea-646/readback-checkpoint.json','utf8'))}catch{}
 const report=await observeProtected(r,process.env,fetch,value=>save(out,value),readback);
 console.log(JSON.stringify({scope:report.scope,reason:report.reason??null,observations:report.observations.map(({name,path,status,outcome,reason,...other})=>({name,status,outcome,reason,...Object.fromEntries(Object.entries(other).filter(([key])=>['testKey','testApi','generalMode','webhookConfigured','isolatedStore','storeAccess','credentialScopeVerified','checkoutDisabled','storageReady','applicationDenied','svgRendered'].includes(key)))})),certificationCredit:0}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await main();
