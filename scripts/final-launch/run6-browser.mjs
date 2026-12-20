import assert from 'node:assert/strict';
import {verify,createPublicKey} from 'node:crypto';
import {realpathSync} from 'node:fs';

import {contractFor,profileFor,successorProfile} from './release-target.mjs';
import {exercise,flows,admit,browserTarget} from './run6-lifecycle.mjs';
import {routes} from './hosted-observations.mjs';
const release=contractFor('653').release;
export function approval(bytes,signature,publicKey){
 assert.match(String(publicKey),/^-----BEGIN PUBLIC KEY-----/);
 const key=createPublicKey(publicKey);assert.equal(key.asymmetricKeyType,'ed25519');
 assert(verify(null,bytes,key,signature));
 const f=JSON.parse(bytes);
 assert.deepEqual(f.release,browserTarget(f));
 assert.equal(f.scope,'653-disposable-preview');assert.equal(f.disposable,true);
 assert(typeof f.operator==='string'&&f.operator.trim()&&typeof f.approver==='string'&&f.approver.trim());
 assert.notEqual(f.operator.trim().toLowerCase(),f.approver.trim().toLowerCase());
 assert(Date.parse(f.expires)>Date.now());assert(['alpha','beta'].includes(f.tenant));
 assert(Object.hasOwn(flows,f.module));assert.equal(f.externalDelivery,false);
 assert(Array.isArray(f.writes));assert.equal(f.sinkOnly,true);assert.equal(f.production,false);
 return f;
}
export function allowed(f,path,method){
 if(!path.startsWith('/')||path.startsWith('//')||path.includes('\\'))return false;
 const u=new URL(path,release.origin);
 if(u.origin!==release.origin||u.pathname.includes('%')||u.hash)return false;
 if(['GET','HEAD'].includes(method))return true;
 return method==='POST'&&f.writes.includes(path)&&
  /^\/api\/(portal|connect|ctp)\//.test(u.pathname)&&
  !/publish|checkout|payment|password|login|logout|token|admin|invitation|native-|webhook|factory-projects/i.test(path);
}
async function restrict(c,f){
 const release=browserTarget(f);
 await c.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.origin!==release.origin||!allowed(f,u.pathname+u.search,req.method()))return route.abort();
  try{
   const res=await route.fetch({maxRedirects:0,timeout:15000});
   try{if(res.status()>=300&&res.status()<400)return await route.abort();await route.fulfill({response:res})}
   finally{await res.dispose()}
  }catch{await route.abort().catch(()=>{})}
 });
 await c.routeWebSocket('**/*',ws=>ws.close());
}
// Bind controls by accessible name in the reviewed synthetic install. No JS, headers,
// general HTTP commands or literal observation values are accepted from the fixture.
export function browserOps(f){
 const release=browserTarget(f);
 const [action,observe]=flows[f.module],ops={};
 for(const name of [action,observe,'invalid','recover','cleanup','absent','deny']){
  const p=f.controls[name];assert(p&&Array.isArray(p.steps));
  if(name==='deny'){
   assert(allowed(f,p.resource,'GET')&&(new URL(p.resource,release.origin).pathname.includes(f.marker)||new URL(p.resource,release.origin).searchParams.get('key')===f.marker));
   assert(p.resource.startsWith('/api/portal/'));
   ops[name]=async ctx=>{
    const res=await ctx.request.get(release.origin+p.resource,{maxRedirects:0,timeout:12000});
    try{return {status:res.status()}}finally{await res.dispose()}
   };continue;
  }
  if([action,'invalid','cleanup'].includes(name))assert(p.steps.some(s=>s.click&&s.response&&allowed(f,s.response,'POST')));
  ops[name]=async(ctx,{path})=>{
   const page=await ctx.newPage();page.setDefaultTimeout(10000);
   try{
    await page.route('**/*',route=>{
     if([observe,'absent'].includes(name)&&!['GET','HEAD'].includes(route.request().method()))return route.abort();
     return route.fallback();
    });
    const res=await page.goto(release.origin+path,{waitUntil:'domcontentloaded'});
    assert.equal(res.status(),200);assert.equal(page.url(),release.origin+path);
    const main=page.getByRole('main').first();await main.waitFor();
    await main.getByText(new RegExp(routes[f.module][2],'i')).first().waitFor();
    if(name==='absent'){
     assert(p.ready);
     await main.getByText(p.ready,{exact:true}).waitFor();
     return await main.getByText(f.marker,{exact:true}).count()===0;
    }
    let status;
    for(const s of p.steps){
     if(s.click){
      const button=main.getByRole('button',{name:s.click,exact:true});
      assert(!/publish|send email|charge|pay now|go live/i.test(s.click));
      if(s.response){
       assert(allowed(f,s.response,'POST'));
       const [reply]=await Promise.all([page.waitForResponse(r=>r.url()===release.origin+s.response&&r.request().method()==='POST'),button.click()]);
       status=reply.status();if(name!=='invalid')assert(reply.ok());
      }else await button.click();
     }else{
      const el=main.getByLabel(s.label,{exact:true});
      if(s.check===true)await el.check();
      else if(s.select)await el.selectOption(s.select);
      else await el.fill(s.value);
     }
    }
    if(name==='invalid')return {status};
    if(name==='cleanup'||name==='recover'){await main.getByText(p.confirm,{exact:true}).waitFor();return}
    const result={};
    for(const [key,field] of Object.entries(p.fields)){
     const el=main.locator(field.selector);await el.waitFor({state:'visible'});
     const raw=field.attr?await el.getAttribute(field.attr):await el.innerText();
     assert(raw!==null&&raw.length>0);
     if(field.type==='bytes'){
      const url=new URL(raw,release.origin);assert.equal(url.origin,release.origin);assert(allowed(f,url.pathname+url.search,'GET'));
      const file=await ctx.request.get(url.href,{maxRedirects:0,timeout:12000});
      try{assert.equal(file.status(),200);result[key]=await file.body()}finally{await file.dispose()}
     }else result[key]=field.type==='json'?JSON.parse(raw):raw.trim();
    }
    return result;
   }finally{await page.close()}
  };
 }
 return ops;
}
export async function runBrowser({bytes,signature,publicKey,roots,out}){
 const f=approval(bytes,signature,publicKey);assert.equal(f.mode,'browser');
 const release=browserTarget(f);
 const ops=browserOps(f);
 const tenants=[f.tenant,f.tenant,f.tenant==='alpha'?'beta':'alpha'];
 assert.equal(roots.length,3);
 const paths=roots.map((root,i)=>(release.branch?successorProfile:profileFor)(root,release,tenants[i],'portal'));
 assert(paths.every(Boolean));assert.equal(new Set(paths.map(p=>realpathSync(p).toLowerCase())).size,3);
 const {chromium}=await import('playwright');
 const opened=[];
 try{
  for(const [i,path] of paths.entries()){
   const c=await chromium.launchPersistentContext(path,{channel:'chrome',headless:true,serviceWorkers:'block',timeout:15000});
   opened.push(c);await restrict(c,{...f,writes:i===0?f.writes:[]});
   await admit(c,tenants[i],routes[f.module][1],release);
  }
  const [writer,reader,foreign]=opened;
  return await exercise({tenant:f.tenant,id:f.module,writer,reader,foreign,fixture:f,ops,out});
 }finally{await Promise.allSettled(opened.map(c=>c.close()))}
}
