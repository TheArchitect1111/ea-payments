// Exact-release, read-only portal access and responsive login checks.
// Does not sign in, provision identities, alter MFA, or execute module writes.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {admissible} from './protected-preflight.mjs';
import {pins,routePath,routes} from './hosted-observations.mjs';
import {save} from '../../lib/ea-principal/closure.mjs';
const r=pins(JSON.parse(readFileSync('config/closure/ea-646.json','utf8')));
const report={scope:'run1-live-portal-access-and-sign-in-only',release:r,trace:randomUUID(),startedAt:new Date().toISOString(),routes:[],views:[],certificationCredit:0,productionAuthorized:false};
const checkpoint=()=>save('artifacts/ea-646/run1-portal-live.json',report);
assert(admissible(r,process.env));const credential=process.env.VERCEL_AUTOMATION_BYPASS_SECRET;assert(credential);
const prior=JSON.parse(readFileSync('artifacts/ea-646/protected-preflight.json','utf8'));
assert.deepEqual(prior.release,r);assert(prior.observations.some(x=>x.name==='exact-preview-build'&&x.identityMatched===true&&x.outcome==='OBSERVED_PASS'));
const read=async path=>{
 const response=await fetch(r.origin+path,{method:'GET',headers:{'x-vercel-protection-bypass':credential,accept:'text/html'},redirect:'manual',signal:AbortSignal.timeout(18000)});
 const location=response.headers.get('location');let redirectLogin=false;
 try{const url=location?new URL(location,r.origin):null;redirectLogin=url?.origin===r.origin&&url.pathname==='/portal/login'}catch{}
 await response.body?.cancel().catch(()=>{});
 return {status:response.status,redirectLogin,denied:[401,403].includes(response.status)||([301,302,303,307,308].includes(response.status)&&redirectLogin)};
};
const paths=['alpha','beta'].flatMap(t=>Object.keys(routes).map(id=>({tenant:t,module:id,path:routePath(t,id)})));
assert.equal(paths.length,46);
for(let i=0;i<paths.length;i+=4){
 const batch=await Promise.all(paths.slice(i,i+4).map(async row=>{try{return {...row,...await read(row.path),at:new Date().toISOString()}}catch{return {...row,denied:false,status:null,at:new Date().toISOString(),reason:'transport-unavailable'}}}));
 report.routes.push(...batch);checkpoint();
}
let browser;
try{
 const {chromium}=await import(pathToFileURL(process.env.EA_RUN1_BROWSER).href);
 browser=await chromium.launch({channel:'chrome',headless:true});
 for(const path of ['/portal/login','/factory-preview/sign-in?mode=client']){
  const context=await browser.newContext({serviceWorkers:'block'});
  try{
   await context.route('**/*',async route=>{
    const q=route.request();if(new URL(q.url()).origin!==r.origin||!['GET','HEAD'].includes(q.method())){await route.abort();return;}
    try{const response=await route.fetch({headers:{...q.headers(),'x-vercel-protection-bypass':credential},maxRedirects:0,timeout:12000});try{await route.fulfill({response})}finally{await response.dispose()}}catch{await route.abort().catch(()=>{})}
   });
   const page=await context.newPage();
   for(const width of [390,1440]){
    const item={path,width,trace:randomUUID(),at:new Date().toISOString(),ok:false};
    let errors=0;const err=()=>errors++;page.on('pageerror',err);
    try{
     await page.setViewportSize({width,height:900});
     const response=await page.goto(r.origin+path,{waitUntil:'domcontentloaded',timeout:20000});
     const input=page.locator('input[type="email"],input[autocomplete="username"]').first();
     await input.waitFor({state:'visible',timeout:8000});
     const ui=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,hasVisibleSubmit:[...document.querySelectorAll('button[type="submit"],input[type="submit"]')].some(el=>el.getBoundingClientRect().width>0&&el.getBoundingClientRect().height>0),visibleEmail:[...document.querySelectorAll('input[type="email"],input[autocomplete="username"]')].some(el=>el.getBoundingClientRect().width>0&&el.getBoundingClientRect().height>0)}));
     Object.assign(item,ui,{status:response?.status()??null,exactPath:page.url()===r.origin+path,pageErrors:errors});
     item.ok=item.status===200&&item.exactPath&&item.width===width&&item.scrollWidth<=width+2&&item.hasVisibleSubmit&&item.visibleEmail&&errors===0;
    }catch{item.reason='sign-in-render-unavailable'}
    finally{page.off('pageerror',err)}
    report.views.push(item);checkpoint();
   }
  }finally{await context.close()}
 }
}catch{report.browserReason='browser-unavailable-or-failed'}
finally{await browser?.close().catch(()=>{})}
report.finishedAt=new Date().toISOString();report.moduleLifecycleVerified=false;report.humanSessionVerified=false;checkpoint();
console.log(JSON.stringify({scope:report.scope,routeDenials:report.routes.filter(x=>x.denied).length,totalRoutes:report.routes.length,unverifiedRoutes:report.routes.filter(x=>!x.denied).map(({tenant,module,status})=>({tenant,module,status})),views:report.views.map(({path,width,status,ok,reason,pageErrors,scrollWidth})=>({path,width,status,ok,reason,pageErrors,scrollWidth})),browserReason:report.browserReason??null,certificationCredit:0}));
if(report.routes.length!==46||report.routes.some(x=>!x.denied)||report.views.length!==4||report.views.some(x=>!x.ok))process.exitCode=2;
