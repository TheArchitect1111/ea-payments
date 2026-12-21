import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import {chromium} from '@playwright/test';
const out='test-results/ea-website-only';
mkdirSync(out,{recursive:true});
const port=3217,origin='http://127.0.0.1:'+port;
const env={PATH:process.env.PATH,HOME:process.env.HOME,CI:'1',NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1',VERCEL_ENV:'preview',VERCEL_TARGET_ENV:'preview',VERCEL_GIT_COMMIT_REF:'ea/website-only-release-20261221',VERCEL_GIT_COMMIT_SHA:process.env.GITHUB_SHA||'fixture'};
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{env,stdio:['ignore','pipe','pipe']});
let serverLog='';server.stdout.on('data',b=>serverLog+=b);server.stderr.on('data',b=>serverLog+=b);
const checks=[];
let browser;
async function ready(){
 for(let i=0;i<60;i++){
  try{const r=await fetch(origin+'/ea-storefront/launch',{signal:AbortSignal.timeout(4000)});if(r.ok)return;}catch{}
  if(server.exitCode!==null)throw Error('Local preview exited '+server.exitCode);
  await new Promise(r=>setTimeout(r,1000));
 }
 throw Error('Local preview not ready');
}
function pass(name,details={}){checks.push({name,...details});console.log('WEBSITE_BROWSER_PASS '+name+' '+JSON.stringify(details));}
async function layout(page,label){
 await page.evaluate(async()=>{await document.fonts.ready;for(const img of document.images)img.loading='eager';await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));});
 const result=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,broken:[...document.images].filter(i=>!i.complete||i.naturalWidth===0).map(i=>i.getAttribute('src')?.slice(0,120)),headings:document.querySelectorAll('h1').length}));
 assert.ok(result.scroll<=result.width+1,label+' horizontal overflow '+JSON.stringify(result));
 assert.deepEqual(result.broken,[],label+' broken images');assert.equal(result.headings,1,label+' h1');
 pass(label+' layout',result);
}
async function visible(page,selector){
 const r=await page.locator(selector).evaluate(e=>{const b=e.getBoundingClientRect();return {top:b.top,bottom:b.bottom,height:innerHeight,focused:document.activeElement===e};});
 assert.ok(r.top>=-2&&r.top<r.height&&r.bottom>0,JSON.stringify(r));return r;
}
try{
 await ready();browser=await chromium.launch({headless:true});
 for(const viewport of [{width:320,height:700},{width:390,height:844},{width:768,height:1024},{width:1440,height:900}]){
  const name=String(viewport.width),context=await browser.newContext({viewport,reducedMotion:'reduce'});
  // No browser traffic to any real customer/provider. The only POST is a mock
  // of our contact API; no live email or other external delivery.
  let captured=null;
  await context.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin!==origin)return route.abort();
   if(req.method()==='POST'){
    if(u.pathname==='/api/contact'){captured=req.postDataJSON();return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true})});}
    return route.abort();
   }
   return route.continue();
  });
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const response=await page.goto(origin+'/ea-storefront/launch',{waitUntil:'networkidle'});
  assert.equal(response?.status(),200);await page.getByRole('heading',{name:'You have a business to run. We can help.'}).waitFor();
  await layout(page,name+' storefront');
  assert.equal(await page.locator('.ea-slide-controls').count(),1);assert.equal(await page.getByRole('button',{name:'Pause',exact:true}).count(),0);
  await page.getByRole('button',{name:'Next scenario'}).click();assert.match(await page.locator('.ea-slide-caption').innerText(),/community/);await page.getByRole('button',{name:'Previous scenario'}).click();
  assert.deepEqual(await page.locator('[data-flagship]').evaluateAll(es=>es.map(e=>e.getAttribute('data-flagship'))),['websites','portals']);
  assert.equal(await page.locator('.ea-guide-card').count(),3);assert.equal(await page.locator('[data-sample-site]').count(),3);assert.equal(await page.locator('.ea-slide-dots button').count(),6);
  assert.equal(await page.locator('.ea-suboption').count(),22);assert.equal(await page.locator('.ea-suboption[data-available="inquiry"]').count(),2);
  assert.deepEqual(await page.locator('.ea-ranked-product').evaluateAll(es=>es.slice(0,4).map(e=>e.getAttribute('data-offering'))),['websites','portals','customer-acquisition','automation']);
  assert.equal(await page.locator('.ea-legal-footer nav a').count(),6);
  assert.equal(await page.locator('.ea-header-bar').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(0, 0, 0)');
  assert.equal(await page.locator('.ea-header-bar .ea-nav a').first().evaluate(e=>getComputedStyle(e).color),'rgb(255, 255, 255)');
  await page.locator('#free-qr .ea-branded-qr img[data-branded="true"]').waitFor();
  assert.match(await page.locator('#free-qr').innerText(),/\$0/);
  assert.equal(await page.locator('.ea-hero .ea-free-cta').getAttribute('href'),'/contact?offering=qr&goal=attract');
  assert.equal(await page.locator('#free-qr .ea-free-cta').getAttribute('href'),'/contact?offering=qr&goal=attract');
  const flow=page.locator('.ea-connected-demo');for(let i=0;i<5;i++)await flow.locator('.ea-flow-action button').click();
  assert.equal(await flow.locator('.ea-flow-status[data-complete="true"]').count(),2);assert.equal(await flow.locator('.ea-flow-track li[data-done="true"]').count(),5);await flow.locator('.ea-flow-action button').click();
  assert.equal(await flow.locator('.ea-flow-track li[data-done="true"]').count(),0);
  assert.equal(await page.locator('#experience-gallery,#find-my-solution,.ea-stories').count(),0);
  await page.evaluate(()=>{if(document.activeElement instanceof HTMLElement)document.activeElement.blur();window.scrollTo({top:0,behavior:'instant'});});
  const hero=await page.locator('.ea-hero .ea-free-cta').boundingBox();assert.ok(hero&&hero.y>=0&&hero.y+hero.height<=viewport.height,name+' free QR action not in first screen');
  const imageUrls=await page.locator('img[src^="/"]:not([src="/ea-logo.png"])').evaluateAll(es=>es.map(e=>e.getAttribute('src')));assert.equal(new Set(imageUrls).size,imageUrls.length,'duplicate local homepage image');
  await page.screenshot({path:out+'/'+name+'-home.png',fullPage:true,animations:'disabled'});
  const dp=await context.newPage();assert.equal((await dp.goto(origin+'/ea-storefront/product/websites',{waitUntil:'networkidle'}))?.status(),200);assert.equal(await dp.locator('[data-sample-site]').count(),3);assert.deepEqual(await dp.locator('[data-sample-site]').evaluateAll(es=>es.map(e=>e.getAttribute('data-sample-site'))),['shop','consultant','trainer']);await layout(dp,name+' website portfolio');await dp.screenshot({path:out+'/'+name+'-website-portfolio.png',fullPage:true,animations:'disabled'});await dp.close();
  const pp=await context.newPage();assert.equal((await pp.goto(origin+'/ea-storefront/portals',{waitUntil:'networkidle'}))?.status(),200);await layout(pp,name+' portal product');assert.equal(await pp.locator('.ea-connected-demo').count(),1);assert.equal(await pp.locator('a[href*="offering=portals"]').count(),0);await pp.close();
  for(const g of ['start','attract','simplify','career','celebrate']){const gp=await context.newPage();assert.equal((await gp.goto(origin+'/ea-storefront/solutions/'+g,{waitUntil:'networkidle'}))?.status(),200);await layout(gp,name+' '+g+' path');await gp.close();}
  const shop=await context.newPage();assert.equal((await shop.goto(origin+'/ea-storefront/experience/website/shop'))?.status(),200);await shop.locator('.ea-live-item-info button').first().click();await shop.locator('.ea-demo-review').click();await shop.getByRole('button',{name:'Confirm sample order'}).click();assert.match(await shop.locator('.ea-live-confirm [role=status]').innerText(),/No real order/);await layout(shop,name+' sample shop');await shop.screenshot({path:out+'/'+name+'-shop.png',fullPage:true,animations:'disabled'});await shop.close();for(const scenario of ['consultant','trainer']){const example=await context.newPage();assert.equal((await example.goto(origin+'/ea-storefront/experience/website/'+scenario,{waitUntil:'networkidle'}))?.status(),200);await layout(example,name+' '+scenario+' site');await example.screenshot({path:out+'/'+name+'-'+scenario+'.png',fullPage:true,animations:'disabled'});await example.close();}
  const card=await context.newPage();assert.equal((await card.goto(origin+'/ea-storefront/experience/card/digital-card-2'))?.status(),200);await card.locator('.ea-card-phone').waitFor();assert.match(await card.locator('.ea-card-phone').innerText(),/Taylor Brooks/);await layout(card,name+' sample card');await card.close();
  await page.locator('#free-qr .ea-free-cta').click();await page.waitForURL('**/contact?offering=qr&goal=attract');
  const message=page.locator('textarea[name="message"]');assert.match(await message.inputValue(),/My goal: Attract more customers/);
  await page.locator('input[name="name"]').fill('Synthetic QA');await page.locator('input[name="email"]').fill('qa@example.invalid');await message.fill('Synthetic QA: no delivery.');await page.locator('form button[type="submit"]').click();await page.getByText('Thank you. Your message has been sent to EA.').waitFor();assert.equal(captured.offering,'qr');assert.equal(captured.intent,'general');assert.deepEqual(errors,[]);
  pass(name+' free QR first screen, connected workflow, priority, local images, mocked contact');
  await context.close();
 }
 const unavailable=['digital-card','brand-identity','automation','career-kit'];
 for(const slug of unavailable){
  const r=await fetch(origin+'/ea-storefront/product/'+slug);assert.equal(r.status,404,slug);
 }
 for(const path of ['/qr-studio','/ea-storefront/catalog','/api/ea-storefront/design','/ea-storefront/product/brand-identity/sandbox','/api/ea-storefront/qr?url=https%3A%2F%2Fexample.invalid','/contact?offering=digital-card']){
  const r=await fetch(origin+path);assert.equal(r.status,404,path);
 }
 assert.equal((await fetch(origin+'/ea-storefront/demo/unknown')).status,404);
 assert.equal((await fetch(origin+'/ea-storefront/solutions/unknown')).status,404);
 for(const id of ['digital-card-1','digital-card-2','digital-card-3'])assert.equal((await fetch(origin+'/ea-storefront/experience/card/'+id)).status,200);
 assert.equal((await fetch(origin+'/ea-storefront/experience/card/unknown')).status,404);
 pass('unavailable routes and self-service denied');
 writeFileSync(out+'/results.json',JSON.stringify({scope:'local compiled app; loopback only; mocked contact; no hosted acceptance or provider receipt',commit:process.env.GITHUB_SHA,checks},null,2));
 console.log('RUN2_BROWSER_COMPLETE '+checks.length+' checks; no live delivery');
}finally{
 await browser?.close();server.kill('SIGTERM');writeFileSync(out+'/server.log',serverLog);
}
